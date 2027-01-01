const webpack = require('webpack');
const path = require('path');
const TerserPlugin = require('terser-webpack-plugin');
const appsScriptHtml = require('./scripts/apps-script-html.cjs');
// XWiki's legacy styles refer to server-root assets that the standalone
// editor does not vendor. Keep those URLs as-is instead of resolving them.
const cssLoader = {
  loader: 'css-loader',
  options: { url: { filter: (url) => !url.startsWith('/') } }
};

module.exports = {
  entry: './src/app.js',

  // Strip type syntax in webpack; tsc checks types without emitting files.
  experiments: { typescript: true },

  output: {
    filename: 'pedigree.min.js',
    // Keep asset URLs relative, including when Apps Script inlines the bundle.
    publicPath: '',
    path: path.resolve(__dirname, 'dist'),
  },

  externals: [
    'XWiki', // XWiki JS library
    'Class', // PrototypeJS
    'Prototype',
    '$$',
    '$',
    '$F',
  ],

  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        loader: 'babel-loader',
        options: {
          presets: ['@babel/preset-env']
        }
      },
      {
        test: /\.css$/,
        use: [
          'style-loader',
          cssLoader,
        ]
      },
      {
        test: /\.scss$/,
        use: [
          'style-loader',
          cssLoader,
          'sass-loader',
        ]
      },
      {
        // PDFKit's small color profile must also work in the offline bundle.
        test: /\.icc$/i,
        type: 'asset/inline'
      },
      {
        test: /\.(png|svg|jpe?g|gif|eot|ttf|woff2?)$/i,
        type: 'asset/resource',
        generator: { filename: 'assets/[contenthash][ext][query]' }
      }
    ]
  },

  devServer: {
    static: { directory: __dirname },
    host: '127.0.0.1',
    port: 9000,
    devMiddleware: { publicPath: '/' }
  },

  optimization: {
    minimize: true,
    minimizer: [
      new TerserPlugin({
        extractComments: true,
        terserOptions: {
          mangle: {
            reserved: ['$super'],
          },
        },
      }),
    ],
  },

  plugins: [
    // i18next's ESM entry omits the MIT notice. Let Terser include it in the license file.
    new webpack.BannerPlugin({
      test: /\.js$/,
      banner: require('fs').readFileSync(path.join(path.dirname(require.resolve('i18next/package.json')), 'LICENSE'), 'utf8').trim()
    }),
    // the app version comes only from package.json (bumped with "npm version")
    new webpack.DefinePlugin({
      __APP_VERSION__: JSON.stringify(require('./package.json').version)
    }),
    {
      apply: (compiler) => {
        const syncLLM = () => {
          const fs = require('fs');
          const path = require('path');
          const mdPath = path.resolve(__dirname, 'LLMInstructions.md');
          const jsPath = path.resolve(__dirname, 'src', 'script', 'llmInstructionsContent.js');
          if (fs.existsSync(mdPath)) {
            const content = fs.readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');
            const jsContent = '/* Auto-generated from LLMInstructions.md - DO NOT EDIT DIRECTLY */\nexport const LLM_INSTRUCTIONS = ' + JSON.stringify(content) + ';\nexport default LLM_INSTRUCTIONS;\n';
            if (!fs.existsSync(jsPath) || fs.readFileSync(jsPath, 'utf8') !== jsContent) {
              fs.writeFileSync(jsPath, jsContent, 'utf8');
              console.log('\n[SyncLLMInstructions] Synced LLMInstructions.md -> src/script/llmInstructionsContent.js');
            }
          }
        };
        compiler.hooks.beforeRun.tap('SyncLLMInstructions', syncLLM);
        compiler.hooks.watchRun.tap('SyncLLMInstructions', (comp, callback) => {
          syncLLM();
          if (typeof callback === 'function') callback();
        });

        compiler.hooks.afterEmit.tap('AutoCopyMinJsPlugin', (compilation) => {
          // The dev server serves its own bundle in memory. Do not overwrite
          // the checked-in production bundle, especially on a failed build.
          if (compiler.options.mode !== 'production' || compilation.errors.length) return;
          const fs = require('fs');
          const path = require('path');
          const crypto = require('crypto');
          const distFile = path.resolve(__dirname, 'dist', 'pedigree.min.js');
          const licenseFile = 'pedigree.min.js.LICENSE.txt';
          const targetFile = path.resolve(__dirname, 'pedigree.min.js');
          if (fs.existsSync(distFile)) {
            const bundle = fs.readFileSync(distFile);
            fs.writeFileSync(path.resolve(__dirname, 'dist', 'pedigree-js.html'), appsScriptHtml(bundle));
            fs.copyFileSync(path.resolve(__dirname, 'dist', licenseFile), path.resolve(__dirname, licenseFile));
            fs.copyFileSync(distFile, targetFile);
            console.log('\n[AutoCopyMinJsPlugin] Updated pedigree.min.js and generated dist/pedigree-js.html');

            // Keep the static entry point's cache-busting manifest in sync with the
            // bundle. The URL in index.html changes automatically on every new build.
            const bundleHash = crypto.createHash('sha256')
              .update(bundle)
              .digest('hex')
              .slice(0, 12);
            const versionJson = JSON.stringify({ version: bundleHash }, null, 2) + '\n';
            fs.writeFileSync(path.resolve(__dirname, 'version.json'), versionJson, 'utf8');
            fs.writeFileSync(path.resolve(__dirname, 'dist', 'version.json'), versionJson, 'utf8');
            console.log('\n[AutoCopyMinJsPlugin] Updated version.json -> ' + bundleHash);
          }
          const distAssets = path.resolve(__dirname, 'dist', 'assets');
          const targetAssets = path.resolve(__dirname, 'assets');
          if (fs.existsSync(distAssets)) {
            if (!fs.existsSync(targetAssets)) fs.mkdirSync(targetAssets, { recursive: true });
            for (const file of fs.readdirSync(distAssets)) {
              fs.copyFileSync(path.join(distAssets, file), path.join(targetAssets, file));
            }
          }
          // Also copy LLMInstructions.md to dist
          const mdSource = path.resolve(__dirname, 'LLMInstructions.md');
          const mdDist = path.resolve(__dirname, 'dist', 'LLMInstructions.md');
          if (fs.existsSync(mdSource)) {
            fs.copyFileSync(mdSource, mdDist);
          }
        });
      }
    }
  ],

  resolve: {
    extensions: ['.js', '.ts', '.json', '.wasm'],
  	alias: {
      'pedigree': path.resolve(__dirname, 'src/script/'),
      'vendor': path.resolve(__dirname, 'public/vendor/'),
  	}
  }
};
