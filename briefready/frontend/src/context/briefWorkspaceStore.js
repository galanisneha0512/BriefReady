import { createContext, useContext } from 'react';

export const BriefWorkspaceContext = createContext(null);

export function useBriefWorkspace() {
  const ctx = useContext(BriefWorkspaceContext);
  if (!ctx) {
    throw new Error('useBriefWorkspace must be used inside BriefWorkspaceProvider');
  }
  return ctx;
}
