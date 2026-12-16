/// <reference types="vite/client" />
import type { AiraApi } from '../shared/types';

declare global {
  interface Window {
    aira: AiraApi;
  }
}

export {};
