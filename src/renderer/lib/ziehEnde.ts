/**
 * Hat ein Zug den Knoten wirklich bewegt? (#1431)
 *
 * ReactFlow ruft `onNodeDragStop` auch fuer einen blossen Klick auf einen
 * Knoten. Das Einrasten der Lage darf dort nicht laufen: es schrieb die
 * gerasterte Lage in den Store, waehrend ReactFlow die ungerasterte anzeigte
 * (bei Rahmen bis zu ein Raster Abweichung, Kabel- und Inhaltszuordnung
 * rechneten mit der Store-Lage). Ein Klick aendert nichts.
 *
 * Fehlt der Startwert, gilt der Zug als bewegt: dann ist unbekannt, was zu
 * vergleichen waere, und das bisherige Verhalten bleibt.
 */
export const hatSichBewegt = (
  start: { x: number; y: number } | undefined,
  ende: { x: number; y: number },
): boolean => !start || start.x !== ende.x || start.y !== ende.y
