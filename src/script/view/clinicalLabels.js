import { t } from 'pedigree/i18n';
import en from '../locales/ui/en.json' with { type: 'json' };

// Clinical models expose English labels alongside stored codes. Only match a
// complete preset within its own group. Never use a record value as an i18next key.
function presetLabels(group) {
  const keys = new Map(Object.entries(en[group]).map(([key, label]) => [label, group + '.' + key]));
  return value => keys.has(value) ? t(keys.get(value)) : value;
}

export const ancestryLabel = presetLabels('ancestryOption');
export const ancestrySource = presetLabels('ancestrySource');
export const diagnosisLabel = presetLabels('diagnosisOption');
export const testOptionLabel = presetLabels('testOption');
export const sexWarning = presetLabels('sexWarning');
export const iscnLabel = presetLabels('iscn');
export const repeatLabel = presetLabels('repeatDisorder');
export const predictionLabel = presetLabels('prediction');
export const conditionError = presetLabels('conditionError');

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
