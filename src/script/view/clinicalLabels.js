import { t, presetLabels } from 'pedigree/i18n';

export const ancestryLabel = presetLabels('ancestryOption');
export const ancestrySource = presetLabels('ancestrySource');
export const diagnosisLabel = presetLabels('diagnosisOption');
export const testOptionLabel = presetLabels('testOption');
export const sexWarning = presetLabels('sexWarning');
export const iscnLabel = presetLabels('iscn');
export const repeatLabel = presetLabels('repeatDisorder');
export const predictionLabel = presetLabels('prediction');
export const conditionError = presetLabels('conditionError');

const LIFE_STATUS_LABELS = {
  alive: 'person.alive', deceased: 'person.deceased', stillborn: 'person.stillborn',
  miscarriage: 'person.miscarriage', unborn: 'person.unborn', aborted: 'person.aborted'
};

export function lifeStatusLabel(status) {
  return Object.prototype.hasOwnProperty.call(LIFE_STATUS_LABELS, status) ? t(LIFE_STATUS_LABELS[status]) : status;
}

// Recognize whole age labels from ageCalc. Leave other text entered at death intact.
export function chartAge(value) {
  if (value === 'not born yet') return t('chart.notBorn');
  const parts = /^(\d{1,3})\s*(y|yrs|mo|wk|weeks|days?)$/.exec(value);
  if (!parts) return value;
  const count = Number(parts[1]);
  switch (parts[2]) {
    case 'y':
    case 'yrs': return t('chart.years', { count });
    case 'mo': return t('chart.months', { count });
    case 'wk': return t('chart.weeks', { count });
    case 'weeks': return t('person.weeks', { count });
    default: return t('chart.days', { count });
  }
}
