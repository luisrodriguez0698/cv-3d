/* Datos de ejemplo de una empresa ficticia (NorteERP). */

export type OrderStatus = "entregado" | "en-camino" | "preparando" | "cancelado";
export type InvoiceStatus = "timbrada" | "pendiente" | "cancelada";

export interface OrderLine {
  sku: string;
  qty: number;
  price: number;
}

export interface Order {
  id: string;
  clientId: string;
  date: string; // ISO
  status: OrderStatus;
  lines: OrderLine[];
}

export interface Product {
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  min: number;
  max: number;
}

export interface Client {
  id: string;
  name: string;
  city: string;
  contact: string;
  rfc: string;
  tier: "Oro" | "Plata" | "Bronce";
}

export interface Invoice {
  folio: string;
  orderId: string;
  clientId: string;
  amount: number;
  date: string;
  status: InvoiceStatus;
}

export const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const SALES_2026 = [412, 438, 465, 451, 498, 526, 541, 533, 572, 604, 631, 0];
export const SALES_2025 = [356, 371, 392, 388, 405, 431, 446, 452, 470, 489, 512, 560];
export const CURRENT_MONTH = 10;

export const CATEGORIES = [
  { name: "Abarrotes", value: 214 },
  { name: "Bebidas", value: 168 },
  { name: "Limpieza", value: 97 },
  { name: "Cuidado personal", value: 82 },
  { name: "Panadería", value: 41 },
  { name: "Lácteos", value: 29 },
];

export const PRODUCTS: Product[] = [
  { sku: "ABR-001", name: "Arroz súper extra 1 kg", category: "Abarrotes", price: 32, stock: 340, min: 80, max: 500 },
  { sku: "ABR-014", name: "Frijol negro 900 g", category: "Abarrotes", price: 41, stock: 46, min: 60, max: 300 },
  { sku: "ABR-022", name: "Aceite vegetal 1 L", category: "Abarrotes", price: 48, stock: 120, min: 50, max: 250 },
  { sku: "BEB-003", name: "Agua natural 1.5 L", category: "Bebidas", price: 14, stock: 610, min: 200, max: 900 },
  { sku: "BEB-017", name: "Café de altura 340 g", category: "Bebidas", price: 189, stock: 0, min: 20, max: 120 },
  { sku: "BEB-021", name: "Jugo de naranja 1 L", category: "Bebidas", price: 36, stock: 74, min: 40, max: 200 },
  { sku: "LIM-008", name: "Detergente 2 kg", category: "Limpieza", price: 96, stock: 18, min: 30, max: 150 },
  { sku: "LIM-011", name: "Cloro 950 ml", category: "Limpieza", price: 22, stock: 205, min: 60, max: 300 },
  { sku: "CUI-004", name: "Jabón de tocador 3 pzas", category: "Cuidado personal", price: 38, stock: 95, min: 40, max: 200 },
  { sku: "PAN-002", name: "Pan de caja grande", category: "Panadería", price: 52, stock: 31, min: 25, max: 90 },
  { sku: "LAC-006", name: "Leche entera 1 L", category: "Lácteos", price: 27, stock: 12, min: 48, max: 240 },
  { sku: "LAC-009", name: "Queso de bola 500 g", category: "Lácteos", price: 145, stock: 22, min: 10, max: 60 },
];

export const CLIENTS: Client[] = [
  { id: "C-01", name: "Abarrotes Doña Mary", city: "Tuxtla Gutiérrez", contact: "María López", rfc: "LOMM800101AB1", tier: "Oro" },
  { id: "C-02", name: "Minisúper El Sol", city: "Chiapa de Corzo", contact: "Raúl Pérez", rfc: "PERR850512CD2", tier: "Plata" },
  { id: "C-03", name: "Farmacia San Pedro", city: "Tuxtla Gutiérrez", contact: "Ana Ruiz", rfc: "FSP120304EF3", tier: "Oro" },
  { id: "C-04", name: "Tienda La Esperanza", city: "Berriozábal", contact: "José Díaz", rfc: "DIAJ900707GH4", tier: "Bronce" },
  { id: "C-05", name: "Comercial Grijalva", city: "Tuxtla Gutiérrez", contact: "Laura Gómez", rfc: "CGR150909IJ5", tier: "Oro" },
  { id: "C-06", name: "Depósito Las Palmas", city: "Suchiapa", contact: "Pedro Hernández", rfc: "HEPP780315KL6", tier: "Plata" },
  { id: "C-07", name: "Súper Coita", city: "Ocozocoautla", contact: "Rosa Martínez", rfc: "SCO180220MN7", tier: "Plata" },
  { id: "C-08", name: "Cremería La Vaquita", city: "Tuxtla Gutiérrez", contact: "Luis Torres", rfc: "TOLL880808OP8", tier: "Bronce" },
];

const L = (sku: string, qty: number): OrderLine => ({ sku, qty, price: PRODUCTS.find((p) => p.sku === sku)!.price });

export const ORDERS: Order[] = [
  { id: "PED-10482", clientId: "C-01", date: "2026-11-28", status: "entregado", lines: [L("ABR-001", 120), L("BEB-003", 300), L("LIM-011", 140)] },
  { id: "PED-10481", clientId: "C-02", date: "2026-11-28", status: "en-camino", lines: [L("BEB-021", 90), L("ABR-022", 80), L("PAN-002", 30)] },
  { id: "PED-10479", clientId: "C-03", date: "2026-11-27", status: "preparando", lines: [L("CUI-004", 200), L("LIM-011", 220)] },
  { id: "PED-10478", clientId: "C-04", date: "2026-11-27", status: "cancelado", lines: [L("ABR-014", 60), L("LAC-006", 40)] },
  { id: "PED-10476", clientId: "C-05", date: "2026-11-26", status: "entregado", lines: [L("ABR-001", 400), L("ABR-022", 220), L("BEB-003", 600), L("LIM-008", 80)] },
  { id: "PED-10475", clientId: "C-06", date: "2026-11-26", status: "en-camino", lines: [L("BEB-003", 250), L("LIM-008", 40)] },
  { id: "PED-10473", clientId: "C-07", date: "2026-11-25", status: "entregado", lines: [L("ABR-001", 150), L("BEB-017", 40), L("LAC-009", 20)] },
  { id: "PED-10470", clientId: "C-08", date: "2026-11-25", status: "preparando", lines: [L("LAC-006", 80), L("LAC-009", 10)] },
  { id: "PED-10466", clientId: "C-01", date: "2026-11-22", status: "entregado", lines: [L("ABR-014", 100), L("BEB-021", 60)] },
  { id: "PED-10461", clientId: "C-05", date: "2026-11-20", status: "entregado", lines: [L("CUI-004", 150), L("LIM-011", 90), L("PAN-002", 40)] },
];

export const INVOICES: Invoice[] = [
  { folio: "A-2291", orderId: "PED-10482", clientId: "C-01", amount: 17880, date: "2026-11-28", status: "timbrada" },
  { folio: "A-2290", orderId: "PED-10476", clientId: "C-05", amount: 44120, date: "2026-11-26", status: "timbrada" },
  { folio: "A-2289", orderId: "PED-10475", clientId: "C-06", amount: 7340, date: "2026-11-26", status: "pendiente" },
  { folio: "A-2288", orderId: "PED-10473", clientId: "C-07", amount: 15460, date: "2026-11-25", status: "pendiente" },
  { folio: "A-2287", orderId: "PED-10478", clientId: "C-04", amount: 3540, date: "2026-11-27", status: "cancelada" },
  { folio: "A-2286", orderId: "PED-10466", clientId: "C-01", amount: 6260, date: "2026-11-22", status: "timbrada" },
];

export const orderTotal = (o: Order) => o.lines.reduce((a, l) => a + l.qty * l.price, 0);
export const money = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
export const fmtDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
export const clientById = (id: string) => CLIENTS.find((c) => c.id === id);
export const productBySku = (sku: string) => PRODUCTS.find((p) => p.sku === sku);
