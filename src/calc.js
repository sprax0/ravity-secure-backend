export function calculateBeltTotal(altezza, lunghezza, prezzoMq) {
  if (!altezza || !lunghezza || !prezzoMq) return null;
  const step1 = altezza / 10;
  const step2 = step1 * 0.19;
  const prezzoGiunzione = step2 >= 0.38 ? step2 : 0.38;
  const consumoMq = (altezza * lunghezza) / 1000000;
  const prezzoMaterialePrima = consumoMq * prezzoMq;
  return prezzoMaterialePrima + prezzoGiunzione;
}

export function calculateMaterialOnly(altezza, lunghezza, prezzoMq, divideFactor = 3.3) {
  if (!altezza || !lunghezza || !prezzoMq || !divideFactor) return null;
  const consumoMq = (altezza * lunghezza) / 1000000;
  const prezzoMaterialePrima = consumoMq * prezzoMq;
  return prezzoMaterialePrima / divideFactor;
}

export function parsePositiveNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}
