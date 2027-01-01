import PedigreeEditor from './script/pedigree';
import DriveBackend from './script/DriveBackend';
import { getLanguage, installNativeDialogTranslations, observeTranslations } from './script/i18n';

import '@fortawesome/fontawesome-free/js/fontawesome'
import '@fortawesome/fontawesome-free/js/solid'

import '../public/vendor/xwiki/xwiki-min.css';
import '../public/vendor/xwiki/fullScreen.css';
import '../public/vendor/xwiki/colibri.css';
import '../public/vendor/phenotips/Widgets.css';
import '../public/vendor/phenotips/DateTimePicker.css';
import '../public/vendor/phenotips/Skin.css';
import './script/view/modalPatch';
import './style/editor.css';

var editor;

document.observe('dom:loaded',function() {
  function initializeEditor(patientDataUrl, requestedLanguage) {
    // Resolve the language before translating dialogs or rendering the editor.
    document.documentElement.setAttribute('lang', getLanguage(requestedLanguage));
    installNativeDialogTranslations();
    observeTranslations(document.body);

    var driveIdMatch = patientDataUrl ? patientDataUrl.match(/[-\w]{25,}/) : null;

    if (driveIdMatch && DriveBackend.isAppScriptEnvironment()) {
      editor = new PedigreeEditor();
      editor.getDriveFileSelector().openFile(driveIdMatch[0], 'Imported from URL');
    } else {
      editor = new PedigreeEditor({
        patientDataUrl: patientDataUrl
      });
    }
  }

  if (DriveBackend.isAppScriptEnvironment() && typeof google.script.url !== 'undefined') {
    google.script.url.getLocation(function(location) {
      var params = (location && location.parameter) || {};
      initializeEditor(params.patientDataUrl || params.f, params.lang);
    });
  } else {
    var urlParams = new URLSearchParams(window.location.search);
    var patientDataUrl = urlParams.get('patientDataUrl') || urlParams.get('f');
    initializeEditor(patientDataUrl, urlParams.get('lang'));
    if (!patientDataUrl) {
      var driveState = DriveBackend.parseDriveStateParam(window.location.search);
      if (driveState && editor && editor.getDriveFileSelector) {
        editor.getDriveFileSelector().handleDriveStateLaunch(driveState);
      }
    }
  }
});
