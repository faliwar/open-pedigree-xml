import Disorder from 'pedigree/disorder';
import HPOTerm from 'pedigree/hpoTerm';
import { createHpoLink, createMondoLink } from 'pedigree/view/ontologyLink';
import { mondoId } from 'pedigree/model/conditionIds';
import { fetchHpoSuggestions, localHpoSuggestionId } from 'pedigree/model/hpoSuggestions';
import { fetchMondoSuggestions, matchesMondoSuggestion, rankMondoSuggestions } from 'pedigree/model/mondoSuggestions';
import AgeCalc from 'pedigree/view/ageCalc';
import { t as ui } from 'pedigree/i18n';
import { ancestryLabel, ancestrySource, diagnosisLabel, testOptionLabel, sexWarning } from 'pedigree/view/clinicalLabels';
import { classificationInfo, testTypeInfo, isMitochondrialTest, compactAge, ANCESTRY_OPTIONS, suggestedFields } from 'pedigree/model/clinicalData';
import { showVariantInfoCard, closeVariantInfoCard, canShowTestInfoCard } from 'pedigree/view/variantInfoCard';
import { checkChromosomalSexDiscordance, formatSexDiscordanceWarning } from 'pedigree/model/iscnLookup';
import { suggestAncestryFromAncestors, formatAncestrySuggestionHint } from 'pedigree/model/ancestryInheritance';

/**
 * NodeMenu is a UI Element containing options for AbstractNode elements
 *
 * @class NodeMenu
 * @constructor
 * @param {Array} data Contains objects corresponding to different menu items
 *
 {
 [
    {
        'name' : the name of the menu item,
        'label' : the text label above this menu option,
        'type' : the type of form input. (eg. 'radio', 'date-picker', 'text', 'textarea', 'disease-picker', 'select'),
        'values' : [
                    {'actual' : actual value of the option, 'displayed' : the way the option will be seen in the menu} ...
                    ]
    }, ...
 ]
 }

 Note: when an item is specified as "inactive" it is completely removed from the menu; when it
       is specified as "disabled" it is greyed-out and does not allow selection, but is still visible.
 */
var NodeMenu = Class.create({
  initialize : function(data, tabs, otherCSSClass) {
    this.canvas = editor.getWorkspace().canvas || $('body');
    var cssClass = 'menu-box';
    if (otherCSSClass) {
      cssClass += ' ' + otherCSSClass;
    }
    this.menuBox = new Element('div', {'class' : cssClass, 'data-no-translate': '1'});

    this.closeButton = new Element('span', {'class' : 'close-button'}).update('×');
    this.menuBox.insert({'top': this.closeButton});
    var hideMenu = this.hide.bindAsEventListener(this);
    this.closeButton.observe('click', hideMenu);
    this.closeButton.observe('touchend', hideMenu);

    this.form = new Element('form', {'method' : 'get', 'action' : '', 'class': 'tabs-content'});
    this.form.observe('submit', function(e) {
      e.stop();
    });

    this.tabs = {};
    this.tabHeaders = {};
    if (tabs && tabs.length > 0) {
      this.tabTop = new Element('dl', {'class':'tabs'});
      for (var i = 0; i < tabs.length; i++) {
        var tabName = tabs[i];
        var activeClass = (i == 0) ? 'active' : '';
        this.tabs[tabName] = new Element('div', {'id': 'tab_' + tabName, 'class': 'content ' + activeClass});
        this.form.insert(this.tabs[tabName]);

        var tabLabel = tabName === 'Personal' ? ui('person.personalTab') : ui('person.clinicalTab');
        this.tabHeaders[tabName] = new Element('dd', {'class': activeClass}).insert(new Element('a').update(tabLabel));
        var _this = this;
        var switchTab = function(tabName) {
          return function() {
            closeVariantInfoCard();
            for (var tab in _this.tabs) {
              if (_this.tabs.hasOwnProperty(tab)) {
                if (tab != tabName) {
                  _this.tabs[tab].className = 'content';
                  _this.tabHeaders[tab].className = '';
                } else {
                  _this.tabs[tab].className = 'content active';
                  _this.tabHeaders[tab].className = 'active';
                }
              }
            }
            _this.reposition();
          };
        };
        this.tabHeaders[tabName].observe('click', switchTab(tabName));
        this.tabTop.insert(this.tabHeaders[tabName]);
      }
      var div = new Element('div', {'class': 'tabholder'}).insert(this.tabTop).insert(this.form);
      this.menuBox.insert({'bottom' : div});
    } else {
      this.singleTab = new Element('div', {'class': 'tabholder'}).insert(this.form);
      this.menuBox.insert({'bottom' : this.singleTab});
      this.closeButton.addClassName('close-button-old');
      this.form.addClassName('content');
    }

    this.fieldMap = {};
    // Generate fields
    var _this = this;
    data.each(function(d) {
      if (typeof (_this._generateField[d.type]) == 'function') {
        var insertLocation = _this.form;
        if (d.tab && _this.tabs.hasOwnProperty(d.tab)) {
          insertLocation = _this.tabs[d.tab];
        }
        insertLocation.insert(_this._generateField[d.type].call(_this, d));
      }
    });

    // Optional toggle for distinct sex assigned at birth vs. gender so standard view stays clean
    if (this.fieldMap['gender'] && this.fieldMap['sex_at_birth']) {
      var toggleBox = new Element('div', {'class': 'field-box field-distinct_sex_gender'});
      var toggleLabel = new Element('label', {'class': 'field-name'}).update(ui('person.distinctSex'));
      var toggleCheckbox = new Element('input', {type: 'checkbox', name: 'distinct_sex_gender', value: '1'});
      toggleLabel.insert({'top': toggleCheckbox});
      toggleBox.insert(toggleLabel);
      this._distinctSexGenderBox = toggleBox;
      this._distinctSexGenderCheckbox = toggleCheckbox;
      this._distinctSexGenderExpanded = false;
      this._lastSexGenderTarget = null;

      toggleCheckbox.observe('click', function() {
        if (_this._updating) return;
        if (toggleCheckbox.checked) {
          _this._distinctSexGenderExpanded = true;
          _this._syncSexGenderView();
          _this.reposition();
        } else {
          _this._distinctSexGenderExpanded = false;
          if (_this.targetNode && _this.fieldMap['sex_at_birth'].crtValue) {
            _this.fieldMap['sex_at_birth'].crtValue = '';
            _this._setFieldValue['select'].call(_this, _this.fieldMap['sex_at_birth'].element, '');
            document.fire('pedigree:node:setproperty', {
              'nodeID': _this.targetNode.getID(),
              'properties': { 'setSexAtBirth': '' }
            });
          }
          _this._syncSexGenderView();
          _this.reposition();
        }
      });
    }

    var personalTab = this.tabs['Personal'];
    if (personalTab) {
      var checkboxGroup = new Element('div', {'class': 'menu-checkbox-group'});
      personalTab.insert(checkboxGroup);
      var checkboxFieldNames = [
        'proband',
        'consultand',
        'distinct_sex_gender',
        'history_unknown',
        'nocontact',
        'collapsed',
        'monozygotic',
        'zygosity_unknown'
      ];
      checkboxFieldNames.forEach(function(fname) {
        if (fname === 'distinct_sex_gender') {
          if (_this._distinctSexGenderBox) {
            checkboxGroup.insert(_this._distinctSexGenderBox);
          }
        } else if (_this.fieldMap[fname] && _this.fieldMap[fname].element) {
          checkboxGroup.insert(_this.fieldMap[fname].element);
        }
      });
    }

    // Insert in document
    this.hide();
    editor.getWorkspace().getWorkArea().insert(this.menuBox);

    this._onClickOutside = this._onClickOutside.bindAsEventListener(this);

    // Attach pickers
    // date
    var crtYear = new Date().getFullYear();
    window.dateTimePicker = new XWiki.widgets.DateTimePicker({
      year_range: [crtYear - 99, crtYear + 1],
      after_navigate : function(date) {
        this._selector.updateSelectedDate({day: date.getDate(), month: date.getMonth(), year : date.getYear() + 1900}, false);
      }
    });

    // Pre-warm DNS/TCP/TLS connections to remote ontology and variant APIs to eliminate cold-start latency
    ['https://www.ebi.ac.uk', 'https://mygene.info', 'https://eutils.ncbi.nlm.nih.gov', 'https://myvariant.info'].forEach(function(origin) {
      if (document.head && !document.head.querySelector('link[rel="preconnect"][href="' + origin + '"]')) {
        var link = document.createElement('link');
        link.rel = 'preconnect';
        link.href = origin;
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }
    });

    // Shared O(1) LRU Cache with Instant Prefix Interpolation
    var createLRUCache = function(limit) {
      var map = new Map();
      return {
        get: function(key) {
          if (!map.has(key)) return undefined;
          var val = map.get(key);
          map.delete(key);
          map.set(key, val);
          return val;
        },
        set: function(key, val) {
          if (map.has(key)) map.delete(key);
          else if (map.size >= limit) map.delete(map.keys().next().value);
          map.set(key, val);
        },
        getPrefixMatches: function(query, filterFn) {
          for (var len = query.length - 1; len >= 2; len--) {
            var prefix = query.slice(0, len);
            if (map.has(prefix)) {
              return filterFn(map.get(prefix), query);
            }
          }
          return null;
        }
      };
    };

    var deduplicateTopN = function(localArr, remoteArr, maxResults) {
      var unique = [];
      var seen = new Set();
      var lists = [localArr, remoteArr];
      for (var l = 0; l < 2; l++) {
        var arr = lists[l];
        if (!arr) continue;
        for (var i = 0, len = arr.length; i < len; i++) {
          var item = arr[i];
          if (item && item.id && !seen.has(item.id)) {
            seen.add(item.id);
            unique.push(item);
            if (unique.length >= maxResults) return unique;
          }
        }
      }
      return unique;
    };

    var sortGeneResults = function(results, inputStr) {
      var inputUpper = (inputStr || '').toUpperCase().trim();
      var rankResult = function(item) {
        var sym = (item._upperId || (item._upperId = (item.id || item.value || '').toUpperCase()));
        if (sym === inputUpper) return 0; // Exact symbol match guaranteed #1
        if (sym.indexOf(inputUpper) === 0) return 10 + sym.length; // Prefix symbol match (shorter symbol first)
        if (sym.indexOf(inputUpper) > 0) return 50; // Substring symbol match
        var name = (item._upperInfo || (item._upperInfo = (item.info || '').toUpperCase()));
        if (name.indexOf(inputUpper) >= 0) return 100; // Match in gene name
        return 200;
      };
      return results.sort(function(a, b) {
        var rankDiff = rankResult(a) - rankResult(b);
        if (rankDiff !== 0) return rankDiff;
        return (a.value || '').localeCompare(b.value || '');
      });
    };

    // Unified Low-Latency Suggest Initializer for Diseases, Genes, and HPO Terms
    var initFastSuggest = function(selector, config) {
      var cache = createLRUCache(200);
      var inFlightRequests = new Map();

      this.form.select(selector).each(function(item) {
        if (item.hasClassName('initialized')) return;

        var abortController = null;
        var debounceTimer = null;
        var activeRequestId = 0;

        var cancelPending = function() {
          if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
          }
          if (abortController) {
            try {
              abortController.abort();
            } catch (e) {}
            abortController = null;
          }
        };

        item._suggest = new PhenoTips.widgets.Suggest(item, Object.assign({
          minchars: 0,
          delay: 0, // 0ms widget delay: local and cached results render synchronously
          script: function(input, callback) {
            var rawInput = (input || '').strip();
            var normQuery = rawInput.toLowerCase();
            var localResults = config.getLocal(normQuery);

            // 1. Empty or single character: show local suggestions immediately in 0ms
            if (rawInput.length < 2) {
              cancelPending();
              return callback(config.finalize(localResults, [], rawInput));
            }

            // 2. Exact remote cache hit: return immediately in 0ms
            var cachedRemote = cache.get(normQuery);
            if (cachedRemote) {
              cancelPending();
              return callback(config.finalize(localResults, cachedRemote, rawInput));
            }

            // 3. Optimistic 0ms render using local matches + filtered prefix-cache matches
            var prefixMatches = cache.getPrefixMatches(normQuery, config.filterCached);
            if (localResults.length > 0 || (prefixMatches && prefixMatches.length > 0)) {
              callback(config.finalize(localResults, prefixMatches || [], rawInput));
            }

            // 4. Micro-debounced remote fetch (65ms)
            if (debounceTimer) clearTimeout(debounceTimer);
            var requestId = ++activeRequestId;

            debounceTimer = setTimeout(function() {
              if (abortController) {
                try {
                  abortController.abort();
                } catch (e) {}
              }
              abortController = new AbortController();

              var signal = abortController.signal;
              var fetchJSON = function(url) {
                var fetchPromise = inFlightRequests.get(url);
                if (!fetchPromise) {
                  fetchPromise = fetch(url, {
                    method: 'GET',
                    headers: { 'Accept': 'application/json' },
                    signal: signal
                  }).then(function(res) {
                    return res.ok ? res.json() : Promise.reject(res.status);
                  }).finally(function() {
                    inFlightRequests.delete(url);
                  });
                  inFlightRequests.set(url, fetchPromise);
                }
                return fetchPromise;
              };
              var fetchResults = config.fetchRemote ? config.fetchRemote(rawInput, fetchJSON) :
                fetchJSON(config.buildUrl(rawInput)).then(config.parseResponse);
              fetchResults.then(function(remoteDocs) {
                if (signal.aborted || requestId !== activeRequestId) return;
                abortController = null;
                cache.set(normQuery, remoteDocs);
                var currentLocal = config.getLocal(normQuery);
                callback(config.finalize(currentLocal, remoteDocs, rawInput));
              }).catch(function(err) {
                if (signal.aborted || (err && err.name === 'AbortError')) return;
                if (requestId !== activeRequestId) return;
                abortController = null;
                var currentLocal = config.getLocal(normQuery);
                callback(config.finalize(currentLocal, prefixMatches || [], rawInput));
              });
            }, 65);
          },
          varname: 'q',
          noresults: ui('person.noMatches'),
          json: true,
          resultId: 'id',
          resultValue: 'value',
          resultInfo: {},
          enableHierarchy: false,
          enableHideButton: false,
          fadeOnClear: false,
          timeout: 30000,
          parentContainer: $('body')
        }, config.suggestOptions));

        item._suggest.doAjaxRequests = function(h) {
          if (h < this.latestRequest) return;
          if (this.fld.value.length < this.options.minchars) return;
          this.options.script(this.fld.value.strip(), function(results) {
            if (h < this.latestRequest) return;
            this.aSuggestions = results;
            this.createList(this.aSuggestions, this.sources[0]);
          }.bind(this));
        }.bind(item._suggest);

        if (item.hasClassName('multi') && typeof(PhenoTips.widgets.SuggestPicker) != 'undefined') {
          item._suggestPicker = new PhenoTips.widgets.SuggestPicker(item, item._suggest, {
            'showKey' : false,
            'showTooltip' : false,
            'showDeleteTool' : true,
            'enableSort' : false,
            'showClearTool' : true,
            'inputType': 'hidden',
            'listInsertionElt' : 'input',
            'listInsertionPosition' : 'after',
            'acceptFreeText' : true
          });
          // These labels supply the original MONDO/HPO names when the selection changes.
          item._suggestPicker.list.setAttribute('data-no-translate', '1');
          var termLink = item.hasClassName('suggest-hpo') ? createHpoLink :
            (item.hasClassName('suggest-omim') ? createMondoLink : null);
          if (termLink) {
            // Decorate this picker instance, not the shared vendor widget.
            var previousOnItemAdded = item._suggestPicker.onItemAdded;
            item._suggestPicker.onItemAdded = function(input) {
              previousOnItemAdded.call(this, input);
              var label = input && input.next('.value');
              if (!label) return;
              var link = termLink(input.value, label.textContent);
              if (!link) return;
              // Keep the picker's .value contract for reading and removing terms.
              link.classList.add('value');
              label.parentNode.replaceChild(link, label);
            };
          }
        }

        item.addClassName('initialized');

        var showAllSuggestions = function() {
          if (!item._suggest.isActive) {
            item._suggest.prepareContainer();
            item._suggest.latestRequest++;
            item._suggest.doAjaxRequests(item._suggest.latestRequest);
          }
        };
        item.observe('focus', showAllSuggestions);
        item.observe('click', showAllSuggestions);
        item.observe('blur', function() {
          cancelPending();
          item.removeClassName('loading');
        });
        document.observe('ms:suggest:containerCreated', function(event) {
          if (event.memo && event.memo.suggest === item._suggest) {
            item._suggest.container.setAttribute('data-no-translate', '1');
            item._suggest.container.setStyle({
              'overflow': 'auto',
              'maxHeight': document.viewport.getHeight() - item._suggest.container.cumulativeOffset().top + 'px'
            });
          }
        });
      });
    }.bind(this);

    // 1. Diseases: search MONDO and show the code separately from the label.
    initFastSuggest('input.suggest-omim', {
      suggestOptions: {
        resultsParameter: 'rows'
      },
      getLocal: function(q) {
        var legend = editor.getDisorderLegend();
        var knownCases = legend ? legend._affectedNodes || {} : {};
        var local = [];
        Object.keys(knownCases).forEach(function(disorderId) {
          var disorder = legend.getDisorder(disorderId);
          var name = disorder ? disorder.getName() : '';
          var id = mondoId(disorderId) || disorderId;
          var item = { id: id, value: name, info: mondoId(id) || ui('person.localText') };
          if (!q || matchesMondoSuggestion(item, q, false)) local.push(item);
        });
        return local;
      },
      filterCached: function(cachedList, q) {
        return cachedList.filter(function(doc) { return matchesMondoSuggestion(doc, q, false); });
      },
      fetchRemote: fetchMondoSuggestions,
      finalize: function(localResults, remoteResults, query) {
        return rankMondoSuggestions(localResults, remoteResults, query, 5);
      }
    });

    // 2. Genes (MyGene.info v3 with boosted exact/prefix symbol matching)
    initFastSuggest('input.suggest-genes', {
      suggestOptions: {
        resultsParameter: 'docs',
        tooltip: false
      },
      getLocal: function(q) {
        var legend = editor.getGeneLegend();
        var knownCases = legend ? legend._affectedNodes || {} : {};
        var local = [];
        for (var geneId in knownCases) {
          if (knownCases.hasOwnProperty(geneId)) {
            if (q === '' || geneId.toLowerCase().indexOf(q) >= 0) {
              local.push({id: geneId, value: geneId, info: 'Local'});
            }
          }
        }
        return local;
      },
      filterCached: function(cachedList, q) {
        return cachedList.filter(function(hit) {
          return (hit.id && hit.id.toLowerCase().indexOf(q) >= 0) ||
                 (hit.info && hit.info.toLowerCase().indexOf(q) >= 0);
        });
      },
      buildUrl: function(rawInput) {
        var safeToken = rawInput.replace(/[^a-zA-Z0-9_\-\.]/g, '').trim();
        var queryStr;
        if (safeToken.length > 0) {
          queryStr = 'symbol:' + safeToken + '^100 OR symbol:' + safeToken + '*^20 OR name:' + safeToken + '*^5 OR alias:' + safeToken + '*';
        } else {
          queryStr = rawInput + '*';
        }
        return 'https://mygene.info/v3/query?species=human&fields=symbol,name&size=8&q=' + encodeURIComponent(queryStr);
      },
      parseResponse: function(data) {
        var hits = (data && data.hits) || [];
        var remoteHits = [];
        for (var i = 0; i < hits.length; i++) {
          var hit = hits[i];
          if (hit.symbol) {
            remoteHits.push({id: hit.symbol, value: hit.symbol, info: hit.name || ''});
          }
        }
        return remoteHits;
      },
      finalize: function(localResults, remoteResults, rawInput) {
        var combined = deduplicateTopN(localResults, remoteResults, 12);
        return sortGeneResults(combined, rawInput).slice(0, 5);
      }
    });

    // 3. HPO terms (HP via OLS4 with projected fieldList for minimal payload)
    initFastSuggest('input.suggest-hpo', {
      suggestOptions: {
        resultsParameter: 'rows',
        resultAltName: 'synonym',
        resultCategory: 'term_category',
        resultParent: 'is_a'
      },
      getLocal: function(q) {
        var legend = editor.getHPOLegend();
        var knownCases = legend ? legend._affectedNodes || {} : {};
        var local = [];
        for (var key in knownCases) {
          if (knownCases.hasOwnProperty(key)) {
            var hpoId = localHpoSuggestionId(key);
            if (!hpoId) continue;
            var term = legend.getTerm(key);
            var name = term ? term.getName() : '';
            if (q === '' || name.toLowerCase().indexOf(q) >= 0) {
              local.push({id: hpoId, value: name, info: 'Local'});
            }
          }
        }
        return local;
      },
      filterCached: function(cachedList, q) {
        return cachedList.filter(function(doc) {
          return doc.value && doc.value.toLowerCase().indexOf(q) >= 0;
        });
      },
      fetchRemote: fetchHpoSuggestions,
      finalize: function(localResults, remoteResults) {
        return deduplicateTopN(localResults, remoteResults, 5);
      }
    });

    // Update disorder colors
    this._updateDisorderColor = function(id, color) {
      this.menuBox.select('.field-disorders li input[value="' + id + '"]').each(function(item) {
        var colorBubble = item.up('li').down('.disorder-color');
        if (!colorBubble) {
          colorBubble = new Element('span', {'class' : 'disorder-color'});
          item.up('li').insert({top : colorBubble});
        }
        colorBubble.setStyle({background : color});
      });
    }.bind(this);
    document.observe('disorder:color', function(event) {
      if (!event.memo || !event.memo.id || !event.memo.color) {
        return;
      }
      _this._updateDisorderColor(event.memo.id, event.memo.color);
    });

    // Update gene colors
    this._updateGeneColor = function(id, color) {
      this.menuBox.select('.field-candidate_genes li input[value="' + id + '"]').each(function(item) {
        var colorBubble = item.up('li').down('.disorder-color');
        if (!colorBubble) {
          colorBubble = new Element('span', {'class' : 'disorder-color'});
          item.up('li').insert({top : colorBubble});
        }
        colorBubble.setStyle({background : color});
      });
    }.bind(this);
    document.observe('gene:color', function(event) {
      if (!event.memo || !event.memo.id || !event.memo.color) {
        return;
      }
      _this._updateGeneColor(event.memo.id, event.memo.color);
    });
  },

  _generateEmptyField : function (data) {
    var result = new Element('div', {'class' : 'field-box field-' + data.name});
    var label = new Element('label', {'class' : 'field-name'}).update(data.label);
    result.inputsContainer = new Element('div', {'class' : 'field-inputs'});
    result.insert(label).insert(result.inputsContainer);
    this.fieldMap[data.name] = {
      'type' : data.type,
      'element' : result,
      'default' : data['default'] || '',
      'crtValue' : data['default'] || '',
      'function' : data['function'],
      'inactive' : false
    };
    return result;
  },

  _attachFieldEventListeners : function (field, eventNames, values) {
    var _this = this;
    eventNames.each(function(eventName) {
      field.observe(eventName, function(event) {
        if (_this._updating) {
          return;
        } // otherwise a field change triggers an update which triggers field change etc
        var target = _this.targetNode;
        if (!target) {
          return;
        }
        _this.fieldMap[field.name].crtValue = field._getValue && field._getValue()[0];
        var method = _this.fieldMap[field.name]['function'];

        if (target.getSummary()[field.name].value == _this.fieldMap[field.name].crtValue) {
          return;
        }

        if (method.indexOf('set') == 0 && typeof(target[method]) == 'function') {
          var properties = {};
          properties[method] = _this.fieldMap[field.name].crtValue;
          var event = { 'nodeID': target.getID(), 'properties': properties };
          document.fire('pedigree:node:setproperty', event);
        } else {
          var properties = {};
          properties[method] = _this.fieldMap[field.name].crtValue;
          var event = { 'nodeID': target.getID(), 'modifications': properties };
          document.fire('pedigree:node:modify', event);
        }
        field.fire('pedigree:change');
      });
    });
  },

  update: function(newTarget) {
    var targetChanged = false;
    if (newTarget) {
      if (this.targetNode && this.targetNode !== newTarget) {
        this._commitPendingInputs();
        targetChanged = true;
      }
      this.targetNode = newTarget;
    }

    if (this.targetNode) {
      this._updating = true;   // needed to avoid infinite loop: update -> _attachFieldEventListeners -> update -> ...
      this._targetChanged = targetChanged;
      this._setCrtData(this.targetNode.getSummary());
      this.reposition();
      delete this._targetChanged;
      delete this._updating;
    }
  },

  _commitPendingInputs: function() {
    if (!this.targetNode || this._updating) {
      return;
    }
    var _this = this;
    var target = this.targetNode;
    try {
      if (typeof document !== 'undefined' && document.activeElement &&
          this.menuBox && this.menuBox.contains && this.menuBox.contains(document.activeElement) &&
          typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    } catch (e) {}
    if (!this.targetNode) {
      this.targetNode = target;
    }
    var summary = (typeof target.getSummary === 'function') ? target.getSummary() : null;
    if (!summary) {
      return;
    }
    Object.keys(this.fieldMap).each(function(fieldName) {
      var fieldEntry = _this.fieldMap[fieldName];
      if (!fieldEntry || fieldEntry.inactive || (fieldEntry.type !== 'text' && fieldEntry.type !== 'textarea')) {
        return;
      }
      var inputEl = fieldEntry.type === 'textarea'
        ? fieldEntry.element.down('textarea')
        : fieldEntry.element.down('input[type=text]');
      if (!inputEl || typeof inputEl._getValue !== 'function') {
        return;
      }
      var val = inputEl._getValue()[0];
      var currentModelVal = summary[fieldName] ? summary[fieldName].value : '';
      if (val !== undefined && val !== currentModelVal) {
        fieldEntry.crtValue = val;
        var method = fieldEntry['function'];
        if (method && method.indexOf('set') === 0 && typeof target[method] === 'function') {
          var properties = {};
          properties[method] = val;
          document.fire('pedigree:node:setproperty', { 'nodeID': target.getID(), 'properties': properties });
        }
      }
    });
  },

  _generateField : {
    'radio' : function (data) {
      var result = this._generateEmptyField(data);
      var columnClass = data.columns ? 'field-values-' + data.columns + '-columns' : 'field-values';
      var values = new Element('div', {'class' : columnClass});
      result.inputsContainer.insert(values);
      var _this = this;
      var _generateRadioButton = function(v) {
        var radioLabel = new Element('label', {'class' : data.name + '_' + v.actual}).update(v.displayed);
        var radioButton = new Element('input', {type: 'radio', name: data.name, value: v.actual});
        radioLabel.insert({'top': radioButton});
        radioButton._getValue = function() {
          return [this.value];
        }.bind(radioButton);
        values.insert(radioLabel);
        _this._attachFieldEventListeners(radioButton, ['click']);
      };
      data.values.each(_generateRadioButton);

      return result;
    },
    'checkbox' : function (data) {
      var result = this._generateEmptyField(data);
      var checkbox = new Element('input', {type: 'checkbox', name: data.name, value: '1'});
      result.down('label').insert({'top': checkbox});
      checkbox._getValue = function() {
        return [this.checked];
      }.bind(checkbox);
      this._attachFieldEventListeners(checkbox, ['click']);
      return result;
    },
    'text' : function (data) {
      var result = this._generateEmptyField(data);
      var text = new Element('input', {type: 'text', name: data.name});
      if (data.tip) {
        text.placeholder = data.tip;
      }
      result.inputsContainer.insert(text);
      text.wrap('span');
      text._getValue = function() {
        return [this.value];
      }.bind(text);
      this._attachFieldEventListeners(text, ['input', 'keyup', 'change', 'blur'], [true]);
      return result;
    },
    'textarea' : function (data) {
      var result = this._generateEmptyField(data);
      var properties = {name: data.name};
      properties['class'] = 'textarea-'+data.rows+'-rows'; // for compatibiloity with older browsers not accepting {class: ...}
      var text = new Element('textarea', properties);
      result.inputsContainer.insert(text);
      //text.wrap('span');
      text._getValue = function() {
        return [this.value];
      }.bind(text);
      this._attachFieldEventListeners(text, ['input', 'keyup', 'change', 'blur'], [true]);
      return result;
    },
    'date-picker' : function (data) {
      var result = this._generateEmptyField(data);
      var datePicker = new Element('input', {type: 'text', 'class': 'xwiki-date', name: data.name, 'title': data.format, alt : '' });
      result.insert(datePicker);
      datePicker._getValue = function() {
        if (this.value) {
          var val = this.value;
          var parts = val.split(/[\/\-\.]/);
          if (parts.length === 3) {
            var p0 = parseInt(parts[0], 10);
            var p1 = parseInt(parts[1], 10);
            var p2 = parseInt(parts[2], 10);
            var year, month, day;
            if (p2 > 31) {
              year = p2;
              if (p1 > 12 && p0 <= 12) {
                // MM/DD/YYYY
                month = p0 - 1;
                day = p1;
              } else {
                // DD/MM/YYYY
                day = p0;
                month = p1 - 1;
              }
            } else if (p0 > 31) {
              // YYYY-MM-DD
              year = p0;
              month = p1 - 1;
              day = p2;
            } else {
              // Fallback assumption: DD/MM/YY
              year = p2;
              day = p0;
              month = p1 - 1;
            }
            if (year < 100) year += (year < 50 ? 2000 : 1900);
            var parsed = new Date(year, month, day);
            if (!isNaN(parsed.getTime())) {
              this.alt = parsed.toISO8601 ? parsed.toISO8601() : parsed.toISOString();
            } else {
              this.alt = '';
            }
          } else {
            var ms = Date.parse(this.value);
            if (!isNaN(ms)) {
              var parsed = new Date(ms);
              this.alt = parsed.toISO8601 ? parsed.toISO8601() : parsed.toISOString();
            } else {
              this.alt = '';
            }
          }
        } else {
          this.alt = '';
        }
        return [this.alt ? (Date.parseISO_8601 ? Date.parseISO_8601(this.alt) : new Date(this.alt)) : ''];
      }.bind(datePicker);
      this._attachFieldEventListeners(datePicker, ['xwiki:date:changed', 'change', 'blur']);
      return result;
    },
    'disease-picker' : function (data) {
      var result = this._generateEmptyField(data);
      var diseasePicker = new Element('input', {type: 'text', 'class': 'suggest multi suggest-omim', name: data.name, placeholder: ui('person.addDisorder')});
      result.insert(diseasePicker);
      diseasePicker._getValue = function() {
        var results = [];
        var container = this.up('.field-box');
        if (container) {
          container.select('input[type=hidden][name=' + data.name + ']').each(function(item){
            results.push(new Disorder(item.value, item.next('.value') && item.next('.value').firstChild.nodeValue || item.value));
          });
        }
        return [results];
      }.bind(diseasePicker);
      // Forward the 'custom:selection:changed' to the input
      var _this = this;
      document.observe('custom:selection:changed', function(event) {
        if (event.memo && event.memo.fieldName == data.name && event.memo.trigger && event.findElement() != event.memo.trigger && !event.memo.trigger._silent) {
          Event.fire(event.memo.trigger, 'custom:selection:changed');
          _this.reposition();
        }
      });
      this._attachFieldEventListeners(diseasePicker, ['custom:selection:changed']);
      return result;
    },
    'hpo-picker' : function (data) {
      var result = this._generateEmptyField(data);
      var hpoPicker = new Element('input', {type: 'text', 'class': 'suggest multi suggest-hpo', name: data.name, placeholder: data.placeholder || ui('person.addPhenotype')});
      result.insert(hpoPicker);
      hpoPicker._getValue = function() {
        var results = [];
        var container = this.up('.field-box');
        if (container) {
          container.select('input[type=hidden][name=' + data.name + ']').each(function(item){
            results.push(new HPOTerm(item.value, item.next('.value') && item.next('.value').firstChild.nodeValue || item.value));
          });
        }
        return [results];
      }.bind(hpoPicker);
      // Forward the 'custom:selection:changed' to the input
      var _this = this;
      document.observe('custom:selection:changed', function(event) {
        if (event.memo && event.memo.fieldName == data.name && event.memo.trigger && event.findElement() != event.memo.trigger && !event.memo.trigger._silent) {
          Event.fire(event.memo.trigger, 'custom:selection:changed');
          _this.reposition();
        }
      });
      this._attachFieldEventListeners(hpoPicker, ['custom:selection:changed']);
      return result;
    },
    'gene-picker' : function (data) {
      var result = this._generateEmptyField(data);
      var genePicker = new Element('input', {type: 'text', 'class': 'suggest multi suggest-genes', name: data.name, placeholder: ui('person.addGene')});
      result.insert(genePicker);
      genePicker._getValue = function() {
        var results = [];
        var container = this.up('.field-box');
        if (container) {
          container.select('input[type=hidden][name=' + data.name + ']').each(function(item){
            results.push(item.value);
          });
        }
        return [results];
      }.bind(genePicker);
      // Forward the 'custom:selection:changed' to the input
      var _this = this;
      document.observe('custom:selection:changed', function(event) {
        if (event.memo && event.memo.fieldName == data.name && event.memo.trigger && event.findElement() != event.memo.trigger && !event.memo.trigger._silent) {
          Event.fire(event.memo.trigger, 'custom:selection:changed');
          _this.reposition();
        }
      });
      this._attachFieldEventListeners(genePicker, ['custom:selection:changed']);
      return result;
    },
    'select' : function (data) {
      var result = this._generateEmptyField(data);
      var select = new Element('select', {'name' : data.name});
      result.inputsContainer.insert(select);
      select.wrap('span');
      var _generateSelectOption = function(v) {
        var option = new Element('option', {'value' : v.actual}).update(v.displayed);
        select.insert(option);
      };
      if(data.nullValue) {
        _generateSelectOption({'actual' : '', displayed : '-'});
      }
      if (data.values) {
        data.values.each(_generateSelectOption);
      } else if (data.range) {
        $A($R(data.range.start, data.range.end)).each(function(i) {
          _generateSelectOption({'actual': i, 'displayed' : data.range.format(i)});
        });
      }
      select._getValue = function() {
        return [(this.selectedIndex >= 0) && this.options[this.selectedIndex].value || ''];
      }.bind(select);
      this._attachFieldEventListeners(select, ['change']);
      return result;
    },
    'hidden' : function (data) {
      var result = this._generateEmptyField(data);
      result.addClassName('hidden');
      var input = new Element('input', {type: 'hidden', name: data.name, value: ''});
      result.update(input);
      return result;
    },
    // Ancestry: chips for the chosen groups, a list to add more, "Other..." for free text
    'ancestry-picker' : function (data) {
      var result = this._generateEmptyField(data);
      var _this = this;
      var chips = new Element('div', {'class' : 'ancestry-chips', 'data-no-translate' : '1'});
      var select = new Element('select', {'class' : 'ancestry-add'});
      var other = new Element('input', {'type' : 'text', 'class' : 'ancestry-other', 'placeholder' : ui('person.ancestryInput')});
      other.hide();
      var commit = function(list) {
        var target = _this.targetNode;
        if (!target) {
          return;
        }
        document.fire('pedigree:node:setproperty', { 'nodeID': target.getID(), 'properties': { 'setAncestry': list } });
      };
      var current = function() {
        return (_this.targetNode && _this.targetNode.getAncestry) ? _this.targetNode.getAncestry() : [];
      };
      select.observe('change', function() {
        var v = select.value;
        select.selectedIndex = 0;
        if (v === '__other') {
          other.show();
          other.focus();
        } else if (v) {
          commit(current().concat([v]));
        }
      });
      var addOther = function() {
        var v = other.value.trim();
        other.value = '';
        other.hide();
        if (v) {
          commit(current().concat([v]));
        }
      };
      other.observe('keydown', function(e) {
        if (e.keyCode === 13) {
          e.stop();
          addOther();
        } else if (e.keyCode === 27) {
          e.stop();
          other.value = '';
          other.hide();
        }
      });
      other.observe('blur', addOther);
      chips._onRemove = function(value) {
        commit(current().filter(function(a) { return a !== value; }));
      };
      var suggestions = new Element('div', {'class' : 'ancestry-suggestions', 'data-no-translate' : '1'});
      suggestions.hide();
      suggestions._onAdd = function(list) {
        if (list && list.length) {
          commit(current().concat(list));
        }
      };
      result.inputsContainer.insert(chips).insert(select).insert(other).insert(suggestions);
      return result;
    },
    // Read-only computed value (e.g. Wright's F of a couple's children) with an optional hint
    'info-text' : function (data) {
      var result = this._generateEmptyField(data);
      result.inputsContainer.insert(new Element('div', {'class' : 'menu-info-text'}));
      result.inputsContainer.insert(new Element('div', {'class' : 'menu-info-hint'}));
      return result;
    },
    // Read-only summary of genetic tests and diagnosis details, edited in its own dialog
    'clinical-summary' : function (data) {
      var result = this._generateEmptyField(data);
      var _this = this;
      var summary = new Element('div', {'class' : 'clinical-summary', 'data-no-translate' : '1'});
      var edit = new Element('button', {'type' : 'button', 'class' : 'clinical-summary-edit'}).update(ui('person.edit'));
      edit.observe('click', function(e) {
        e.stop();
        var target = _this.targetNode;
        if (!target) {
          return;
        }
        _this.hide();
        editor.getClinicalDetailsDialog().show(target);
      });
      result.inputsContainer.insert(summary).insert(edit);
      return result;
    }
  },

  show : function(node, x, y) {
    var previous = this.targetNode;
    if (previous && previous !== node) {
      this._commitPendingInputs();
      // the menu moves to another person: the previous one must know its menu is closed,
      // otherwise its hoverbox keeps "menu open" and never shows its buttons or menu again
      try {
        previous.onWidgetHide && previous.onWidgetHide();
      } catch (e) {}
    }
    this._onscreen = true;
    this.targetNode = node;
    this._setCrtData(node.getSummary());
    this.menuBox.show();
    this.reposition(x, y);
    try {
      node.onWidgetShow && node.onWidgetShow();
    } catch (e) {}
    if (!this._boundOnClickOutside) {
      this._boundOnClickOutside = this._onClickOutside.bind(this);
    }
    document.stopObserving('mousedown', this._boundOnClickOutside);
    document.stopObserving('touchend', this._boundOnClickOutside);
    document.observe('mousedown', this._boundOnClickOutside);
    document.observe('touchend', this._boundOnClickOutside);
  },

  hide : function() {
    closeVariantInfoCard();
    try {
      this._commitPendingInputs();
      this.hideSuggestPicker();
    } catch (e) {
      console.warn('Node menu: pending inputs not saved:', e);
    }
    this._onscreen = false;
    if (this._boundOnClickOutside) {
      document.stopObserving('mousedown', this._boundOnClickOutside);
      document.stopObserving('touchend', this._boundOnClickOutside);
    }
    var target = this.targetNode;
    delete this.targetNode;
    this.menuBox.hide();
    if (target) {
      try {
        target.onWidgetHide();
      } catch (e) {}
    }
    try {
      this._clearCrtData();
    } catch (e) {}
  },

  hideSuggestPicker: function() {
    this.form.select('input.suggest').each(function(item) {
      if (item._suggest) {
        item._suggest.clearSuggestions();
      }
    });
  },

  isVisible: function() {
    return this._onscreen;
  },

  _onClickOutside: function (event) {
    var target = event.target;
    // an element the menu has just re-rendered (e.g. the "×" of an ancestry chip or an option of
    // the ancestry list) is no longer in the page: it was inside the menu, not outside
    if (target && target.nodeType === 1 && !document.documentElement.contains(target)) {
      return;
    }
    if (!event.findElement('.menu-box') && !event.findElement('.calendar_date_select') && !event.findElement('.suggestItems') && !event.findElement('.variant-info-card')) {
      this.hide();
    }
  },

  reposition : function(x, y) {
    var isMobile = (window.innerWidth <= 768);
    if (isMobile) {
      // On mobile, .menu-box is fixed at the bottom of the screen (bottom sheet via CSS).
      // Never pan horizontally (which disaligns the canvas) or override fixed CSS positioning!
      if (this.targetNode && this.targetNode.getGraphics) {
        var nodeGraphics = this.targetNode.getGraphics();
        if (nodeGraphics && typeof nodeGraphics.getX === 'function') {
          var nodeScreenPos = editor.getWorkspace().canvasToDiv(nodeGraphics.getX(), nodeGraphics.getY());
          var menuHeight = (this.menuBox && this.menuBox.getHeight) ? this.menuBox.getHeight() : Math.round(window.innerHeight * 0.5);
          var menuTop = window.innerHeight - menuHeight - 10;
          var topBarBottom = 54;
          // If the node is hidden behind the bottom sheet or above the top bar, gently shift vertically:
          if (nodeScreenPos.y > menuTop - 40 || nodeScreenPos.y < topBarBottom + 20) {
            var targetScreenY = Math.max(topBarBottom + 50, Math.min(menuTop - 60, (topBarBottom + menuTop) / 2));
            var deltaScreenY = nodeScreenPos.y - targetScreenY;
            var zoom = editor.getWorkspace().zoomCoefficient || 1;
            editor.getWorkspace().panTo(editor.getWorkspace().viewBoxX, editor.getWorkspace().viewBoxY + Math.floor(deltaScreenY / zoom), true);
          }
        }
      }
      return;
    }

    x = Math.floor(x);
    if (x !== undefined && isFinite(x)) {
      if (this.canvas && x + this.menuBox.getWidth() > (this.canvas.getWidth() + 10)) {
        var delta = x + this.menuBox.getWidth() - this.canvas.getWidth();
        editor.getWorkspace().panByX(delta, true);
        x -= delta;
      }
      this.menuBox.style.left = x + 'px';
    }

    this.menuBox.style.height = '';
    var height = '';
    var top    = '';
    if (y !== undefined && isFinite(y)) {
      y = Math.floor(y);
    } else {
      if (this.menuBox.style.top.length > 0) {
        y  = parseInt(this.menuBox.style.top.match( /^(\d+)/g )[0]);
      }
      if (y === undefined || !isFinite(y) || y < 0) {
        y = 0;
      }
    }

    // Make sure the menu fits inside the screen
    if (this.canvas && this.menuBox.getHeight() >= (this.canvas.getHeight() - 1)) {
      // menu is too big to fit the screen
      top    = 0;
      height = (this.canvas.getHeight() - 1) + 'px';
    } else if (this.canvas.getHeight() < y + this.menuBox.getHeight() + 1) {
      // menu fits the screen, but have to move it higher for that
      var diff = y + this.menuBox.getHeight() - this.canvas.getHeight() + 1;
      var position = (y - diff);
      if (position < 0) {
        top    = 0;
        height = (this.canvas.getHeight() - 1) + 'px';
      } else {
        top    = position + 'px';
        height = '';
      }
    } else {
      top = y + 'px';
      height = '';
    }

    this.menuBox.style.top      = top;
    this.menuBox.style.height   = height;
    this.menuBox.style.overflow = 'auto';
  },

  _clearCrtData : function () {
    var _this = this;
    Object.keys(this.fieldMap).each(function (name) {
      _this.fieldMap[name].crtValue = _this.fieldMap[name]['default'];
      _this._setFieldValue[_this.fieldMap[name].type].call(_this, _this.fieldMap[name].element, _this.fieldMap[name].crtValue);
      _this.fieldMap[name].inactive = false;
    });
  },

  _setCrtData : function (data) {
    var _this = this;
    Object.keys(this.fieldMap).each(function (name) {
      _this.fieldMap[name].crtValue = data && data[name] && typeof(data[name].value) != 'undefined' ? data[name].value : _this.fieldMap[name].crtValue || _this.fieldMap[name]['default'];
      _this.fieldMap[name].inactive = (data && data[name] && (typeof(data[name].inactive) == 'boolean' || typeof(data[name].inactive) == 'object')) ? data[name].inactive : _this.fieldMap[name].inactive;
      _this.fieldMap[name].disabled = (data && data[name] && (typeof(data[name].disabled) == 'boolean' || typeof(data[name].disabled) == 'object')) ? data[name].disabled : _this.fieldMap[name].disabled;
      _this._setFieldValue[_this.fieldMap[name].type].call(_this, _this.fieldMap[name].element, _this.fieldMap[name].crtValue);
      _this._setFieldInactive[_this.fieldMap[name].type].call(_this, _this.fieldMap[name].element, _this.fieldMap[name].inactive);
      _this._setFieldDisabled[_this.fieldMap[name].type].call(_this, _this.fieldMap[name].element, _this.fieldMap[name].disabled);
    });
    if (this._distinctSexGenderBox) {
      if (this.targetNode !== this._lastSexGenderTarget) {
        this._lastSexGenderTarget = this.targetNode;
        this._distinctSexGenderExpanded = !!(this.fieldMap['sex_at_birth'] && this.fieldMap['sex_at_birth'].crtValue);
      } else if (this.fieldMap['sex_at_birth'] && this.fieldMap['sex_at_birth'].crtValue) {
        this._distinctSexGenderExpanded = true;
      }
      this._syncSexGenderView();
    }
  },

  _syncSexGenderView : function () {
    if (!this.fieldMap['gender'] || !this.fieldMap['sex_at_birth']) return;
    var sexAtBirthField = this.fieldMap['sex_at_birth'];
    var genderField = this.fieldMap['gender'];
    var isInactive = !!sexAtBirthField.inactive;
    var hasValue = !!sexAtBirthField.crtValue;
    var showDistinct = !isInactive && (hasValue || !!this._distinctSexGenderExpanded);
    if (this._distinctSexGenderBox) {
      this._toggleFieldVisibility(this._distinctSexGenderBox, isInactive);
      if (this._distinctSexGenderCheckbox) {
        this._distinctSexGenderCheckbox.checked = showDistinct;
      }
    }
    this._toggleFieldVisibility(sexAtBirthField.element, !showDistinct);
    var genderLabel = genderField.element.down('label.field-name');
    if (genderLabel) {
      genderLabel.update(showDistinct ? ui('person.gender') : ui('person.sex'));
    }
  },

  _setFieldValue : {
    'radio' : function (container, value) {
      var target = container.down('input[type=radio][value="' + value + '"]');
      if (target) {
        target.checked = true;
      }
    },
    'checkbox' : function (container, value) {
      var checkbox = container.down('input[type=checkbox]');
      if (checkbox) {
        checkbox.checked = value;
      }
    },
    'text' : function (container, value) {
      var target = container.down('input[type=text]');
      if (target) {
        var nextVal = (value !== undefined && value !== null) ? String(value) : '';
        if (this._updating && !this._targetChanged && typeof document !== 'undefined' && document.activeElement === target) {
          if (target.value === nextVal || target.value.toLowerCase() === nextVal.toLowerCase()) {
            return;
          }
        }
        if (target.value !== nextVal) {
          target.value = nextVal;
        }
      }
    },
    'textarea' : function (container, value) {
      var target = container.down('textarea');
      if (target) {
        var nextVal = (value !== undefined && value !== null) ? String(value) : '';
        if (this._updating && !this._targetChanged && typeof document !== 'undefined' && document.activeElement === target) {
          if (target.value === nextVal || target.value.toLowerCase() === nextVal.toLowerCase()) {
            return;
          }
        }
        if (target.value !== nextVal) {
          target.value = nextVal;
        }
      }
    },
    'date-picker' : function (container, value) {
      var target = container.down('input[type=text].xwiki-date');
      if (target) {
        target.value = value && value.toFormattedString({'format_mask' : target.title}) || '';
        target.alt = value && value.toISO8601() || '';
        target.readOnly = false;
      }
    },
    'disease-picker' : function (container, values) {
      var _this = this;
      var target = container.down('input[type=text].suggest-omim');
      if (target && target._suggestPicker) {
        target._silent = true;
        target._suggestPicker.clearAcceptedList();
        if (values) {
          values.each(function(v) {
            target._suggestPicker.addItem(v.id, v.value, '');
            _this._updateDisorderColor(v.id, editor.getDisorderLegend().getObjectColor(v.id));
          });
        }
        target._silent = false;
      }
    },
    'hpo-picker' : function (container, values) {
      var _this = this;
      var target = container.down('input[type=text].suggest-hpo');
      if (target && target._suggestPicker) {
        target._silent = true;
        target._suggestPicker.clearAcceptedList();
        if (values) {
          values.each(function(v) {
            target._suggestPicker.addItem(v.id, v.value, '');
          });
        }
        target._silent = false;
      }
    },
    'gene-picker' : function (container, values) {
      var _this = this;
      var target = container.down('input[type=text].suggest-genes');
      if (target && target._suggestPicker) {
        target._silent = true;
        target._suggestPicker.clearAcceptedList();
        if (values) {
          values.each(function(v) {
            target._suggestPicker.addItem(v, v, '');
            _this._updateGeneColor(v, editor.getGeneLegend().getObjectColor(v));
          });
        }
        target._silent = false;
      }
    },
    'select' : function (container, value) {
      var select = container.down('select');
      if (select) {
        select.value = value;
      }
      var target = container.down('select option[value="' + value + '"]');
      if (target) {
        target.selected = 'selected';
      }
    },
    'hidden' : function (container, value) {
      var target = container.down('input[type=hidden]');
      if (target) {
        target.value = value;
      }
    },
    'ancestry-picker' : function (container, values) {
      var chips = container.down('.ancestry-chips');
      var select = container.down('select.ancestry-add');
      if (!chips || !select) {
        return;
      }
      values = values || [];
      chips.update('');
      values.forEach(function(v) {
        var chip = new Element('span', {'class' : 'ancestry-chip'}).insert(new Element('span').update(ancestryLabel(v).escapeHTML()));
        var x = new Element('button', {'type' : 'button', 'class' : 'ancestry-chip-remove', 'title' : ui('common.remove'), 'aria-label' : ui('common.remove')}).update('&times;');
        x.observe('click', function(e) {
          e.stop();
          chips._onRemove && chips._onRemove(v);
        });
        chip.insert(x);
        chips.insert(chip);
      });
      // option values stay in English (stored in files); labels are translated
      select.update('');
      select.insert(new Element('option', {'value' : ''}).update(values.length ? ui('person.moreAncestry') : ui('person.addAncestry')));
      ANCESTRY_OPTIONS.forEach(function(o) {
        if (values.indexOf(o) === -1) {
          select.insert(new Element('option', {'value' : o}).update(ancestryLabel(o).escapeHTML()));
        }
      });
      select.insert(new Element('option', {'value' : '__other'}).update(ui('person.ancestryOther')));

      var suggestionsBox = container.down('.ancestry-suggestions');
      if (suggestionsBox) {
        suggestionsBox.update('');
        suggestionsBox.hide();
        var target = this.targetNode;
        var graph = (typeof editor !== 'undefined' && editor && editor.getGraph) ? editor.getGraph() : null;
        if (target && graph && typeof target.getID === 'function') {
          var targetId = target.getID();
          var view = (editor.getView && editor.getView()) || null;
          var suggested = suggestAncestryFromAncestors(graph, targetId, {
            getAncestry: function(id) {
              if (id === targetId) return values;
              var n = (view && view.getNode) ? view.getNode(id) : null;
              return (n && n.getAncestry) ? n.getAncestry() : null;
            }
          });
          if (suggested.length > 0) {
            var head = new Element('div', {'class' : 'ancestry-suggestions-head'});
            head.insert(new Element('span', {'class' : 'ancestry-suggestions-label'}).update(ui('person.ancestors').escapeHTML()));
            if (suggested.length > 1) {
              var importAllBtn = new Element('button', {'type' : 'button', 'class' : 'ancestry-import-all'}).update(ui('person.importAll').escapeHTML());
              importAllBtn.observe('click', function(e) {
                e.stop();
                suggestionsBox._onAdd && suggestionsBox._onAdd(suggested.map(function(item) { return item.ancestry; }));
              });
              head.insert(importAllBtn);
            }
            suggestionsBox.insert(head);

            var listEl = new Element('div', {'class' : 'ancestry-suggestion-chips'});
            suggested.forEach(function(item) {
              var hint = formatAncestrySuggestionHint(item, ancestrySource);
              var btn = new Element('button', {
                'type' : 'button',
                'class' : 'ancestry-suggestion-chip',
                'title' : hint
              }).update('+ ' + ancestryLabel(item.ancestry).escapeHTML());
              btn.observe('click', function(e) {
                e.stop();
                suggestionsBox._onAdd && suggestionsBox._onAdd([item.ancestry]);
              });
              listEl.insert(btn);
            });
            suggestionsBox.insert(listEl);
            suggestionsBox.show();
          }
        }
      }
    },
    'info-text' : function (container, value) {
      var text = container.down('.menu-info-text'), hint = container.down('.menu-info-hint');
      text && text.update(value && value.text ? String(value.text).escapeHTML() : '');
      hint && hint.update(value && value.hint ? String(value.hint).escapeHTML() : '');
    },
    'clinical-summary' : function (container, value) {
      var box = container.down('.clinical-summary');
      if (!box) {
        return;
      }
      box.update('');
      var tests = (value && value.tests) || [];
      var details = (value && value.details) || {};
      var candidates = (value && value.candidateGenes) || [];
      var hasContent = false;

      tests.forEach(function(t) {
        hasContent = true;
        var tt = (t.testType || '').toLowerCase();
        var isMt = isMitochondrialTest(t);
        var cInfo = classificationInfo(t.classification);
        var tone = cInfo.result || 'neutral';
        var badgeText = cInfo.code === 'DECLINED' ? ui('clinical.declined') : cInfo.short;
        var showInfo = canShowTestInfoCard(t);

        var item = new Element('div', { 'class': 'clinical-variant-item' + (showInfo ? ' is-clickable' : '') });
        item.insert(new Element('span', {
          'class': 'variant-badge is-' + tone,
          'title': testOptionLabel(cInfo.label)
        }).update(badgeText.escapeHTML()));

        var typeTag = '';
        if (tt && tt !== 'targeted') {
          typeTag = testTypeInfo(tt).short || tt;
        } else if (isMt) {
          typeTag = 'mtDNA';
        }
        if (typeTag) {
          item.insert(new Element('span', { 'class': 'menu-test-cat-tag' }).update(typeTag.escapeHTML()));
        }

        var headText = t.gene || '';
        var detailParts = [];
        if (tt === 'cytogenetics') {
          headText = t.variant || t.method || 'ISCN';
          if (t.protein) detailParts.push(t.protein);
          if (t.zygosity) detailParts.push(t.zygosity);
        } else {
          if (cInfo.code !== 'NEG' && cInfo.code !== 'DECLINED') {
            if (t.variant) detailParts.push(t.variant);
            if (t.protein) detailParts.push(t.protein);
          }
          if (t.transcript) detailParts.push(t.transcript);
          if (isMt && t.zygosity) {
            detailParts.push(t.zygosity);
          }
        }
        if (t.method && t.method !== headText) detailParts.push(t.method);
        var tipParts = [headText].concat(detailParts);
        if (t.lab) tipParts.push(t.lab);
        if (t.date) tipParts.push(t.date);
        var sexMismatch = checkChromosomalSexDiscordance(t.variant, value && value.gender, value && value.sexAtBirth);
        var sexWarnText = sexMismatch ? formatSexDiscordanceWarning(sexMismatch, sexWarning) : '';
        if (sexWarnText) tipParts.push(sexWarnText);
        item.writeAttribute('title', tipParts.filter(Boolean).join(' · '));

        var textWrap = new Element('span', { 'class': 'clinical-variant-text' });
        textWrap.insert(new Element('strong').update(headText.escapeHTML()));
        if (detailParts.length) {
          textWrap.insert(new Element('span', { 'class': 'clinical-variant-hgvs' }).update(' ' + detailParts.join(' · ').escapeHTML()));
        }
        item.insert(textWrap);

        if (sexMismatch) {
          item.insert(new Element('span', {
            'class': 'menu-sex-warn-badge',
            'title': sexWarnText
          }).update('&#9888;'));
        }

        if (showInfo) {
          var infoTag = new Element('button', {
            'type': 'button',
            'class': 'clinical-variant-info-btn',
            'title': ui('clinical.reference'),
            'aria-label': ui('clinical.reference')
          }).update('&#9432;');
          var openCard = function(e) {
            e.stop();
            showVariantInfoCard(t, item, {
              gender: value && value.gender,
              sexAtBirth: value && value.sexAtBirth
            });
          };
          item.observe('click', openCard);
          infoTag.observe('click', openCard);
          item.insert(infoTag);
        }
        box.insert(item);
        if (sexWarnText) {
          box.insert(new Element('div', { 'class': 'menu-sex-warn-note' }).update('&#9888; ' + sexWarnText.escapeHTML()));
        }
      });

      var lines = [];
      if (candidates.length) {
        lines.push(ui('clinical.candidates') + ' ' + candidates.join(', '));
      }
      Object.keys(details).forEach(function(name) {
        var d = details[name];
        var fields = suggestedFields(d.ontologyLabel || name);
        var bits = [];
        if (d.atdiag) bits.push('dx ' + compactAge(d.atdiag));
        (d.fields || []).forEach(function(f) {
          if (!f.value) return;
          // laterality and histology read fine on their own; receptors, grade etc. need their name
          var bare = /^(breast|laterality|histology)$/i.test(f.name);
          var field = fields.find(function(s) { return s.name === f.name; });
          var label = field ? diagnosisLabel(f.name) : f.name;
          var valueLabel = field && field.options && field.options.includes(f.value) ? diagnosisLabel(f.value) : f.value;
          bits.push(bare ? valueLabel : label + ': ' + valueLabel);
        });
        if (bits.length) lines.push(name + ': ' + bits.join(', '));
      });
      lines.forEach(function(l) {
        hasContent = true;
        box.insert(new Element('div').update(l.escapeHTML()));
      });
      if (!hasContent) {
        box.insert(new Element('span', { 'class': 'clinical-summary-empty' }).update(ui('clinical.empty')));
      }
    }
  },

  _toggleFieldVisibility : function(container, doHide) {
    if (doHide) {
      container.addClassName('hidden');
    } else {
      container.removeClassName('hidden');
    }
  },

  _setFieldInactive : {
    'radio' : function (container, inactive) {
      if (inactive === true) {
        container.addClassName('hidden');
      } else {
        container.removeClassName('hidden');
        container.select('input[type=radio]').each(function(item) {
          if (inactive && Object.prototype.toString.call(inactive) === '[object Array]') {
            item.disabled = (inactive.indexOf(item.value) >= 0);
            if (item.disabled) {
              item.up().addClassName('hidden');
            } else {
              item.up().removeClassName('hidden');
            }
          } else if (!inactive) {
            item.disabled = false;
            item.up().removeClassName('hidden');
          }
        });
      }
    },
    'checkbox' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'text' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'textarea' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'date-picker' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'disease-picker' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'hpo-picker' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'gene-picker' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'select' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'hidden' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'clinical-summary' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'info-text' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    },
    'ancestry-picker' : function (container, inactive) {
      this._toggleFieldVisibility(container, inactive);
    }
  },

  _setFieldDisabled : {
    'radio' : function (container, disabled) {
      if (disabled === true) {
        container.addClassName('hidden');
      } else {
        container.removeClassName('hidden');
        container.select('input[type=radio]').each(function(item) {
          if (disabled && Object.prototype.toString.call(disabled) === '[object Array]') {
            item.disabled = (disabled.indexOf(item.value) >= 0);
          }
          if (!disabled) {
            item.disabled = false;
          }
        });
      }
    },
    'checkbox' : function (container, disabled) {
      var target = container.down('input[type=checkbox]');
      if (target) {
        target.disabled = disabled;
      }
    },
    'text' : function (container, disabled) {
      var target = container.down('input[type=text]');
      if (target) {
        target.disabled = disabled;
      }
    },
    'textarea' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'date-picker' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'disease-picker' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'hpo-picker' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'gene-picker' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'select' : function (container, disabled) {
      // an array disables those options (e.g. adoption options that are not possible)
      container.select('option').each(function(option) {
        option.disabled = !!(disabled && Object.prototype.toString.call(disabled) === '[object Array]' && disabled.indexOf(option.value) >= 0);
      });
    },
    'hidden' : function (container, inactive) {
      // FIXME: Not implemented
    },
    'clinical-summary' : function (container, disabled) {
    },
    'info-text' : function (container, disabled) {
    },
    'ancestry-picker' : function (container, disabled) {
    }
  }
});

export default NodeMenu;