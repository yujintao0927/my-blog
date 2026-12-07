export type MediaConfirmation = {id: string; reasons: string[]};

export function parseMediaConfirmation(fields: unknown): MediaConfirmation[] {
  if (!fields || typeof fields !== 'object' || !('media' in fields) || !Array.isArray(fields.media) || !fields.media.length) return [];
  const result: MediaConfirmation[] = [];
  for (const item of fields.media) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() ||
      !Array.isArray(item.publicReasons) || !item.publicReasons.length) return [];
    const reasons: string[] = [];
    for (const reason of item.publicReasons) {
      if (typeof reason === 'string' && reason.trim()) reasons.push(reason.trim());
      else if (reason && typeof reason === 'object' && typeof reason.role === 'string' && reason.role.trim()
        && (reason.contentId === undefined || (typeof reason.contentId === 'string' && reason.contentId.trim()))) {
        reasons.push([reason.role.trim(), reason.contentId].filter(Boolean).join(' / '));
      } else return [];
    }
    if (result.some(entry => entry.id === item.id)) return [];
    result.push({id: item.id, reasons});
  }
  return result;
}
