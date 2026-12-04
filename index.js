import { getConfig, saveConfig } from '../agent/utils/config.js';
import { listCustomSpecialists } from '../specialists/lib/catalog.js';
import { activationModes, consultationTools, specialistActivationSettings } from '../specialists/lib/activation.js';
import { specialistDecisionModels } from '../classification/specialist-decider.mjs';
import { requirePermission } from '../auth/authorization.js';
// A revisão identifica este contrato para o carregador incremental do Runtime.
// Sem ela, uma tentativa anterior que importou a versão sem `listKeyTabs`
// permanece no cache ESM até uma reinicialização completa.
import { listKeyTabs, listSettingsTabs, listSettingsSections } from './lib/tabs.js?settings-keys-tab-v1';

export { listKeyTabs, listLegacySystemTabs, listSettingsTabs, normalizeSettingsTab } from './lib/tabs.js?settings-keys-tab-v1';

export async function routerTabs(req, res) {
  /**
   * @register_router tabs
   * @method GET
   * @description Lista as abas administrativas declaradas pelos pacotes.
   */
  requirePermission(req, 'auth.users.read');
  return { tabs: listSettingsTabs(), keyTabs: listKeyTabs(), sections: listSettingsSections() };
}

function availableSpecialistProfiles() {
  return listCustomSpecialists()
    .filter(profile => profile.description && Array.isArray(profile.tools) && profile.tools.every(tool => consultationTools.has(tool)))
    .map(({ id, name, description }) => ({ id, name, description }));
}

export function readSpecialistActivation(req) {
  /** @register_router specialist-activation @method GET */
  requirePermission(req, 'auth.users.read');
  const config = getConfig();
  return { botActivation: config.agent?.botActivation === 'context' ? 'context' : 'off', settings: specialistActivationSettings(config), models: specialistDecisionModels, profiles: availableSpecialistProfiles() };
}

export function saveSpecialistActivation(req) {
  /** @register_router specialist-activation @method POST */
  requirePermission(req, 'auth.settings.write');
  const { mode, model, profileIds = [], botActivation } = req.body || {};
  if (!activationModes.includes(mode) || !specialistDecisionModels.some(option => option.id === model)) {
    return { status: 400, error: 'Selecione um modo e um modelo de decisão válidos.' };
  }
  if (!Array.isArray(profileIds) || profileIds.length > 16 || profileIds.some(id => typeof id !== 'string')) {
    return { status: 400, error: 'Selecione até 16 perfis de consulta disponíveis.' };
  }
  if (botActivation !== undefined && !['off', 'context'].includes(botActivation)) {
    return { status: 400, error: 'Selecione um modo de ativação de bots válido.' };
  }
  const allowed = new Set(profileIds.length ? availableSpecialistProfiles().map(profile => profile.id) : []);
  if (profileIds.some(id => !allowed.has(id))) {
    return { status: 400, error: 'Selecione até 16 perfis de consulta disponíveis.' };
  }
  const config = getConfig();
  config.agent = { ...config.agent, specialistActivation: { mode, model, profileIds: [...new Set(profileIds)] } };
  if (botActivation !== undefined) config.agent.botActivation = botActivation;
  saveConfig(config);
  return { botActivation: config.agent.botActivation === 'context' ? 'context' : 'off', settings: specialistActivationSettings(config) };
}
