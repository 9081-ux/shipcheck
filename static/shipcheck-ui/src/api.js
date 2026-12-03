// ShipCheck — Custom UI bridge to the Forge resolver.
import { invoke } from '@forge/bridge';

export async function getVersions(projectKey) {
  return invoke('getVersions', { projectKey });
}

export async function scoreVersion(projectKey, versionId, versionName) {
  return invoke('scoreVersion', { projectKey, versionId, versionName });
}

export async function getConfig(projectKey) {
  return invoke('getConfig', { projectKey });
}

export async function saveConfig(projectKey, config) {
  return invoke('saveConfig', { projectKey, config });
}

export async function getHistory(projectKey, versionId) {
  return invoke('getHistory', { projectKey, versionId });
}
