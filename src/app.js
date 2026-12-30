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

// Keep assistive technology and browser-provided controls in sync with the UI locale.
document.documentElement.setAttribute('lang', getLanguage());
installNativeDialogTranslations();

document.observe('dom:loaded',function() {
  observeTranslations(document.body);
  function initializeEditor(patientDataUrl) {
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
      var patientDataUrl = null;
      if (location && location.parameter) {
        patientDataUrl = location.parameter.patientDataUrl || location.parameter.f;
      }
      initializeEditor(patientDataUrl);
    });
  } else {
    var urlParams = new URLSearchParams(window.location.search);
    var patientDataUrl = urlParams.get('patientDataUrl') || urlParams.get('f');
    initializeEditor(patientDataUrl);
    if (!patientDataUrl) {
      var driveState = DriveBackend.parseDriveStateParam(window.location.search);
      if (driveState && editor && editor.getDriveFileSelector) {
        editor.getDriveFileSelector().handleDriveStateLaunch(driveState);
      }
    }
  }
});
