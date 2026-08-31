/**
 * src/main/ipc/setup.ts
 *
 * Handlers for the setup wizard and the permissions screen: which secrets exist, saving
 * and clearing them, listing the manifest, and opening declared external links.
 *
 * This module must never return a secret value. Only presence is reported.
 */

import capabilities from '../../../app.config';
import { CHANNELS } from '../../shared/channels';
import {
  EmptyInputSchema,
  OpenExternalInputSchema,
  SaveSecretInputSchema,
  SecretKeyInputSchema,
  type SetupStatus,
} from '../../shared/ipc';
import { deleteSecret, listSecretPresence, setSecret } from '../secrets/store';
import { openExternalLink } from '../security/external-links';
import { clearAllCache } from '../storage/cache';
import { handle } from './handle';

export async function getSetupStatus(): Promise<SetupStatus> {
  const presence = await listSecretPresence();
  const secrets = capabilities.secrets.map((declared) => ({
    key: declared.key,
    label: declared.label,
    reason: declared.reason,
    setupDoc: declared.setupDoc,
    required: declared.required,
    present: presence[declared.key] === true,
  }));

  return {
    secrets,
    ready: secrets.every((secret) => !secret.required || secret.present),
  };
}

export function registerSetupHandlers(): void {
  handle(CHANNELS.setupStatus, EmptyInputSchema, getSetupStatus);

  handle(CHANNELS.setupSaveSecret, SaveSecretInputSchema, async ({ key, value }) => {
    // Pasted credentials routinely arrive with a trailing newline or surrounding spaces.
    await setSecret(key, value.trim());
  });

  handle(CHANNELS.setupClearSecret, SecretKeyInputSchema, async ({ key }) => {
    await deleteSecret(key);
    // Cached data may derive from a credential that no longer exists.
    await clearAllCache();
  });

  handle(CHANNELS.permissionsList, EmptyInputSchema, async () => capabilities);

  handle(CHANNELS.linksOpen, OpenExternalInputSchema, async ({ url }) => {
    await openExternalLink(url);
  });
}
