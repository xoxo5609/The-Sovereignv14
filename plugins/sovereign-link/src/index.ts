import { registerPlugin } from '@capacitor/core';
import type { SovereignLinkPlugin } from './definitions';

const SovereignLink = registerPlugin<SovereignLinkPlugin>('SovereignLink');

export * from './definitions';
export { SovereignLink };
