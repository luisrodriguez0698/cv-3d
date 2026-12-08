/** Estado de los semáforos para pruebas (?debug): luz de cada acceso y su línea de alto. */
export const trafficDebug = {
  lights: [] as ("red" | "yellow" | "green")[],
  approaches: [] as { junction: number; group: "A" | "B"; dir: [number, number]; stop: [number, number] }[],
};
