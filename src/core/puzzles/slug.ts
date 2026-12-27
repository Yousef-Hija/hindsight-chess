/** Names in addresses: "Queen's Gambit" becomes "queens-gambit". */
export const slugOf = (name: string): string => name.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
