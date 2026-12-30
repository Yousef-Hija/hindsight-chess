/** Whether the reader wants a page without movement, by a setting of the device or of the app. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches || 'still' in document.documentElement.dataset;
