import { useEffect, useRef, useState } from "react";
import { View, Pressable, StyleSheet, ScrollView, Linking } from "react-native";
import { Text, TextInput } from "../../../src/components/translated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter, Redirect } from "expo-router";
import { normalizePakistaniPhone } from "../../../src/lib/whatsapp";
import { supabase } from "../../../src/lib/supabase";
import { fetchAll } from "../../../src/lib/fetchAll";
import { useAuth } from "../../../src/hooks/useAuth";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { useNetwork } from "../../../src/hooks/useNetwork";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { addPendingOrder, getQueuedQuantityForProduct, newLocalId } from "../../../src/lib/offlineQueue";
import { generateAndShareInvoice } from "../../../src/lib/invoice";
import { showAlert } from "../../../src/lib/alert";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { Button } from "../../../src/components/button";
import { can, getSalesRules } from "../../../src/lib/permissions";
import { effectiveUnitPrice, formatQuantity, splitPacks, UnitType } from "../../../src/lib/units";
import { formatCurrency, isLessThanAmount } from "../../../src/lib/currency";
import { theme } from "../../../src/lib/theme";
import { cachedRead, isNetworkError } from "../../../src/lib/offlineCache";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { BarcodeField, BarcodeScanner, ScanButton, type ScanResult } from "../../../src/components/barcode-scanner";

const PAYMENT_METHODS = [
  { label: "Cash", value: "cash" },
  { label: "JazzCash / Easypaisa", value: "online" },
  { label: "Bank", value: "bank" },
  { label: "Card", value: "card" },
] as const;

const DISCOUNT_TYPES = [
  { label: "Flat (Rs.)", value: "flat" },
  { label: "Percentage (%)", value: "percentage" },
] as const;

type Product = {
  id: string;
  name: string;
  sku?: string | null;
  selling_price: number;
  stock_quantity: number;
  unit_type: UnitType;
  unit: string | null;
  pack_size: number | null;
  pack_price: number | null;
};
type Customer = { id: string; name: string; phone?: string | null; credit_limit?: number | null };
type HeldSale = { id: string; at: string; label: string; cart: CartItem[]; customerId: string; newCustomerName: string; discountType: "flat" | "percentage"; discountValue: string; notes: string };
type LastSale = { orderId: string; number: string; total: number; phone: string | null };
type PrintChoice = "none" | "thermal" | "a4";
const PRINT_KEY = "ezbz_print_after_sale";
const PRINT_OPTIONS = [
  { label: "No print", value: "none" },
  { label: "Thermal", value: "thermal" },
  { label: "A4", value: "a4" },
] as const;
type CartItem = {
  product_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  unit_type: UnitType;
  unit: string | null;
  pack_size: number | null;
  pack_price: number | null;
};

function cartItemSubtotal(item: CartItem): number {
  if (item.unit_type === "pack" && item.pack_size) {
    const { packs, loose } = splitPacks(item.quantity, item.pack_size);
    return packs * (item.pack_price ?? 0) + loose * item.unit_price;
  }
  return item.quantity * item.unit_price;
}

function draftKeyFor(businessId: string, userId: string) {
  return `order_draft_${businessId}_${userId}`;
}

export default function NewOrder() {
  const { business, permissions, role } = useBusiness();
  const { hasModule } = useSubscription();
  const khataOn = hasModule("khata");
  // Without the stock module nobody keeps stock up to date, so it can't stop a sale.
  const stockOn = hasModule("stock");
  const { session } = useAuth();
  const salesRules = getSalesRules(permissions, role === "Owner");
  const discountOptions = DISCOUNT_TYPES.filter((d) =>
    d.value === "flat" ? salesRules.discount_flat : salesRules.discount_percent,
  );
  // Each customer's earlier udhaar, so a payment can also clear old balance.
  const [customerDues, setCustomerDues] = useState<Record<string, number>>({});
  const [customerAdvances, setCustomerAdvances] = useState<Record<string, number>>({});
  const [priceText, setPriceText] = useState<Record<string, string>>({});
  const firstAllowedDiscount = discountOptions[0]?.value;
  // The shop's own discount, put on every new sale. Every member may give it
  // (or less of the same kind), even one who may not give discounts.
  const shopDiscountType: "flat" | "percentage" = business?.default_discount_type === "flat" ? "flat" : "percentage";
  const shopDiscountValue = Number(business?.default_discount_value) || 0;
  const { isConnected } = useNetwork();
  const isDesktop = useIsDesktop();
  const { refresh: refreshOfflineSync } = useOfflineSync();
  const router = useRouter();
  const canAddProduct = can(permissions, "products", "add");
  const canEditProducts = can(permissions, "products", "edit");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<string>("");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [addingProduct, setAddingProduct] = useState(false);
  const [newProductName, setNewProductName] = useState("");
  const [newProductPrice, setNewProductPrice] = useState("");
  const [newProductCost, setNewProductCost] = useState("");
  const [newProductQty, setNewProductQty] = useState("1");
  const [newProductSku, setNewProductSku] = useState("");
  // Extra barcodes (other boxes of the same item): code (lower case) → product id.
  const [extraCodes, setExtraCodes] = useState<Record<string, string>>({});
  // An unknown barcode being linked to an existing product.
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState("");
  const [linking, setLinking] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  // Raw text per cart row's quantity field, kept separate from the parsed
  // numeric `quantity` so intermediate states while typing (e.g. "0.", "2.")
  // aren't immediately clobbered by re-rendering with the parsed number —
  // that was silently making it impossible to type fractional kg/liter.
  const [qtyText, setQtyText] = useState<Record<string, string>>({});
  const [discountType, setDiscountType] = useState<"flat" | "percentage">(firstAllowedDiscount ?? "flat");
  const [discountValue, setDiscountValue] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountPaid, setAmountPaid] = useState("0");
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  // Customer search instead of a long dropdown.
  const [customerQuery, setCustomerQuery] = useState("");
  // Money handed over above the bill: give change back, or clear old udhaar.
  const [extraToUdhaar, setExtraToUdhaar] = useState(false);
  const [printChoice, setPrintChoice] = useState<PrintChoice>("none");
  // Discount, note and bill printing stay folded away until needed.
  const [showExtras, setShowExtras] = useState(false);
  const [lastSale, setLastSale] = useState<LastSale | null>(null);
  const [held, setHeld] = useState<HeldSale[]>([]);
  const [showHeld, setShowHeld] = useState(false);
  const [topIds, setTopIds] = useState<string[]>([]);
  const [showDraftNote, setShowDraftNote] = useState(false);
  const draftRestored = useRef(false);

  const heldKey = business && session ? `held_sales_${business.id}_${session.user.id}` : null;
  useEffect(() => {
    AsyncStorage.getItem(PRINT_KEY)
      .then((v) => {
        if (v === "thermal" || v === "a4" || v === "none") setPrintChoice(v);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!heldKey) return;
    AsyncStorage.getItem(heldKey)
      .then((raw) => setHeld(raw ? JSON.parse(raw) : []))
      .catch(() => setHeld([]));
  }, [heldKey]);
  useEffect(() => {
    if (!business) return;
    // The products sold most in recent sales, for one-tap tiles.
    supabase
      .from("order_items")
      .select("product_id, orders!inner(business_id)")
      .eq("orders.business_id", business.id)
      .order("id", { ascending: false })
      .limit(400)
      .then(({ data }) => {
        const counts: Record<string, number> = {};
        for (const row of (data as { product_id: string | null }[] | null) ?? []) {
          if (row.product_id) counts[row.product_id] = (counts[row.product_id] ?? 0) + 1;
        }
        setTopIds(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 12));
      });
  }, [business?.id]);

  function saveHeld(list: HeldSale[]) {
    setHeld(list);
    if (heldKey) AsyncStorage.setItem(heldKey, JSON.stringify(list)).catch(() => {});
  }

  function holdSale() {
    if (cart.length === 0) return;
    const who =
      customerId === "__new__" ? newCustomerName.trim() : customers.find((c) => c.id === customerId)?.name ?? "Walk-in";
    saveHeld([
      ...held,
      {
        id: newLocalId(),
        at: new Date().toISOString(),
        label: `${who || "Walk-in"} · ${formatCurrency(total)}`,
        cart,
        customerId,
        newCustomerName,
        discountType,
        discountValue,
        notes,
      },
    ]);
    resetFormForNextSale();
  }

  function resumeHeld(h: HeldSale) {
    if (cart.length > 0) {
      return showAlert("Finish this sale first", "Save or hold the sale on screen before opening a held one.");
    }
    setCart(h.cart);
    setCustomerId(h.customerId);
    setNewCustomerName(h.newCustomerName);
    setDiscountType(h.discountType);
    setDiscountValue(h.discountValue);
    setNotes(h.notes);
    saveHeld(held.filter((x) => x.id !== h.id));
    setShowHeld(false);
  }

  // Once the business is known, start with its discount (a restored draft
  // still wins, as it loads after this).
  const [shopDiscountFor, setShopDiscountFor] = useState<string | null>(null);
  if (business && shopDiscountFor !== business.id) {
    setShopDiscountFor(business.id);
    if (shopDiscountValue > 0) {
      setDiscountType(shopDiscountType);
      setDiscountValue(String(shopDiscountValue));
    }
  }

  useEffect(() => {
    if (!business || !session) return;
    AsyncStorage.getItem(draftKeyFor(business.id, session.user.id)).then((raw) => {
      draftRestored.current = true;
      if (!raw) return;
      try {
        const draft = JSON.parse(raw);
        if (draft.cart?.length) setCart(draft.cart);
        if (draft.customerId) setCustomerId(draft.customerId);
        if (draft.newCustomerName) setNewCustomerName(draft.newCustomerName);
        if (draft.newCustomerPhone) setNewCustomerPhone(draft.newCustomerPhone);
        if (draft.discountType) setDiscountType(draft.discountType);
        if (draft.discountValue) setDiscountValue(draft.discountValue);
        if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
        if (draft.amountPaid) setAmountPaid(draft.amountPaid);
        if (draft.amountPaidTouched) setAmountPaidTouched(draft.amountPaidTouched);
        if (draft.notes) setNotes(draft.notes);
        // A quiet line on the screen instead of a popup that has to be closed.
        if (draft.cart?.length) setShowDraftNote(true);
      } catch {}
    });
  }, [business?.id, session?.user.id]);

  useEffect(() => {
    if (!business || !session || !draftRestored.current) return;
    const key = draftKeyFor(business.id, session.user.id);
    if (cart.length === 0) {
      AsyncStorage.removeItem(key);
      return;
    }
    AsyncStorage.setItem(
      key,
      JSON.stringify({
        cart,
        customerId,
        newCustomerName,
        newCustomerPhone,
        discountType,
        discountValue,
        paymentMethod,
        amountPaid,
        amountPaidTouched,
        notes,
      }),
    );
  }, [
    business?.id,
    session?.user.id,
    cart,
    customerId,
    newCustomerName,
    newCustomerPhone,
    discountType,
    discountValue,
    paymentMethod,
    amountPaid,
    amountPaidTouched,
    notes,
  ]);

  function loadCustomers() {
    if (!business) return;
    // Saved copies keep the sale screen usable when the app is opened offline.
    cachedRead(`customer_names_${business.id}`, () =>
      supabase.from("customers").select("id, name, phone, credit_limit").eq("business_id", business.id).order("name"),
    ).then(({ data }) => setCustomers((data as Customer[] | null) ?? []));
    cachedRead(`customer_dues_${business.id}`, () =>
      supabase.rpc("get_customers_with_balance", { p_business_id: business.id }),
    ).then(({ data }) => {
      const dues: Record<string, number> = {};
      const advances: Record<string, number> = {};
      for (const c of (data as { id: string; total_due: number; advance?: number }[] | null) ?? []) {
        dues[c.id] = Number(c.total_due) || 0;
        advances[c.id] = Number(c.advance) || 0;
      }
      setCustomerDues(dues);
      setCustomerAdvances(advances);
    });
  }

  useEffect(() => {
    loadCustomers();
    if (!business) return;
    cachedRead(`sale_products_${business.id}`, () =>
      fetchAll<Product>(() =>
        supabase
          .from("products")
          .select("id, name, sku, selling_price, stock_quantity, unit_type, unit, pack_size, pack_price")
          .eq("business_id", business.id)
          .eq("is_active", true)
          .order("name"),
      ),
    ).then(({ data, error }) => {
      if (error) console.log("Error fetching products:", (error as any)?.message ?? error);
      setProducts((data as Product[] | null) ?? []);
    });
    cachedRead(`sale_barcodes_${business.id}`, () =>
      supabase.from("product_barcodes").select("code, product_id").eq("business_id", business.id),
    ).then(({ data }) => {
      const rows = (data as { code: string; product_id: string }[] | null) ?? [];
      setExtraCodes(Object.fromEntries(rows.map((r) => [r.code.trim().toLowerCase(), r.product_id])));
    });
  }, [business?.id]);

  // The product with this barcode: its main one or any extra box barcode.
  function findByCode(code: string): Product | undefined {
    const q = code.trim().toLowerCase();
    if (!q) return undefined;
    return products.find((p) => (p.sku ?? "").trim().toLowerCase() === q) ?? products.find((p) => p.id === extraCodes[q]);
  }

  async function linkBarcode(p: Product) {
    if (!linkCode) return;
    setLinking(true);
    const { error } = await supabase.rpc("add_product_barcode", { p_product_id: p.id, p_code: linkCode });
    setLinking(false);
    if (error) return showAlert("Barcode not added", error.message);
    setExtraCodes((prev) => ({ ...prev, [linkCode.trim().toLowerCase()]: p.id }));
    setLinkCode(null);
    setLinkSearch("");
    addToCart(p);
  }

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (!!p.sku && p.sku.toLowerCase() === search.trim().toLowerCase()) ||
      extraCodes[search.trim().toLowerCase()] === p.id,
  );

  function addToCart(p: Product) {
    // A tap on a search result adds one "natural" unit: one piece, one whole
    // pack, or (for weight items) a starting 1 so the cashier can edit it to
    // the real amount.
    const startQty = p.unit_type === "pack" ? (p.pack_size ?? 1) : 1;
    setCart((prev) => {
      const existing = prev.find((c) => c.product_id === p.id);
      if (existing) {
        return prev.map((c) =>
          c.product_id === p.id ? { ...c, quantity: c.quantity + startQty } : c,
        );
      }
      return [
        ...prev,
        {
          product_id: p.id,
          name: p.name,
          unit_price: p.selling_price,
          quantity: startQty,
          unit_type: p.unit_type,
          unit: p.unit,
          pack_size: p.pack_size,
          pack_price: p.pack_price,
        },
      ];
    });
  }

  function changeQuantity(productId: string, delta: number) {
    setQtyText((prev) => {
      const { [productId]: _omit, ...rest } = prev;
      return rest;
    });
    setCart((prev) =>
      prev
        .map((c) => (c.product_id === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    );
  }

  // For pack-type items: delta is in whole packs or in single loose units.
  function changePackCount(productId: string, deltaPacks: number) {
    setQtyText((prev) => {
      const { [productId]: _omit, ...rest } = prev;
      return rest;
    });
    setCart((prev) =>
      prev
        .map((c) =>
          c.product_id === productId && c.pack_size
            ? { ...c, quantity: c.quantity + deltaPacks * c.pack_size }
            : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  function setQuantityText(productId: string, text: string) {
    setQtyText((prev) => ({ ...prev, [productId]: text }));
    const num = parseFloat(text);
    if (!isNaN(num) && num >= 0) {
      // Pieces and packs are sold whole; only weight items take fractions.
      setCart((prev) =>
        prev.map((c) =>
          c.product_id === productId ? { ...c, quantity: c.unit_type === "weight" ? num : Math.floor(num) } : c,
        ),
      );
    }
  }

  function setItemPrice(productId: string, text: string) {
    setPriceText((prev) => ({ ...prev, [productId]: text }));
    const num = parseFloat(text);
    if (!isNaN(num) && num > 0) {
      setCart((prev) => prev.map((c) => (c.product_id === productId ? { ...c, unit_price: num } : c)));
    }
  }

  function clearQuantityText(productId: string) {
    setQtyText((prev) => {
      const { [productId]: _omit, ...rest } = prev;
      return rest;
    });
  }

  function removeFromCart(productId: string) {
    clearQuantityText(productId);
    setCart((prev) => prev.filter((c) => c.product_id !== productId));
  }

  async function handleAddNewProduct() {
    if (!business) return;
    const price = parseFloat(newProductPrice);
    const cost = newProductCost.trim() ? parseFloat(newProductCost) : 0;
    const qty = parseInt(newProductQty, 10) || 1;
    if (!newProductName.trim()) {
      return showAlert("Missing info", "Enter the product's name.");
    }
    if (isNaN(price) || price < 0) {
      return showAlert("Missing info", "Enter a valid selling price.");
    }
    if (isNaN(cost) || cost < 0) {
      return showAlert("Missing info", "Enter a valid cost price, or leave it blank.");
    }

    setCreatingProduct(true);
    const { data: newProduct, error } = await supabase
      .from("products")
      .insert({
        business_id: business.id,
        name: newProductName.trim(),
        selling_price: price,
        cost_price: cost,
        stock_quantity: stockOn ? qty : 0,
        low_stock_threshold: 5,
        sku: newProductSku.trim() || null,
      })
      .select("id, name, sku, selling_price, stock_quantity")
      .single();
    setCreatingProduct(false);
    if (error) {
      if (error.code === "23505") return showAlert("Barcode in use", "Another product already has this barcode.");
      showAlert("Error", error.message);
      return;
    }

    const fullProduct: Product = { ...newProduct, unit_type: "each", unit: null, pack_size: null, pack_price: null };
    setProducts((prev) => [...prev, fullProduct]);
    addToCart(fullProduct);
    if (qty !== 1) {
      setQuantityText(newProduct.id, String(qty));
    }
    setNewProductName("");
    setNewProductPrice("");
    setNewProductCost("");
    setNewProductQty("1");
    setNewProductSku("");
    setAddingProduct(false);
  }

  // A scanned barcode (camera or a USB/Bluetooth scanner): add the product
  // that has it, or offer to create one with the barcode filled in.
  function handleBarcode(code: string): ScanResult {
    const match = findByCode(code);
    if (match) {
      // Same step addToCart takes, so the screen can say how many are now in the cart.
      const step = match.unit_type === "pack" ? (match.pack_size ?? 1) : 1;
      const inCart = (cart.find((c) => c.product_id === match.id)?.quantity ?? 0) + step;
      addToCart(match);
      setSearch("");
      return { ok: true, title: match.name, count: formatQuantity(inCart, match) };
    }
    setScanning(false);
    setSearch("");
    const startNew = () => {
      setNewProductSku(code.trim());
      setAddingProduct(true);
    };
    if (canEditProducts && products.length > 0) {
      // Often it is just another box of something already in the shop.
      const buttons = [
        { text: "Add to a product", onPress: () => setLinkCode(code.trim()) },
        ...(canAddProduct ? [{ text: "New product", onPress: startNew }] : []),
        { text: "Cancel", style: "cancel" as const },
      ];
      showAlert(
        "New barcode",
        "No product has this barcode yet. If it is another box of something you already sell, add it to that product.",
        buttons,
      );
    } else if (canAddProduct) {
      startNew();
      showAlert("New barcode", "No product has this barcode yet. Enter its name and price to add it.");
    } else {
      showAlert("Not found", "No product has this barcode.");
    }
    return { ok: false, title: code };
  }

  const validCart = cart.filter((c) => c.quantity > 0);
  // One-tap buttons: best sellers first, then other products to fill the
  // row, so a new shop gets them too. Sold-out ones are left out.
  const tileCount = isDesktop ? 12 : 9;
  const bestSellers = topIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p);
  const quickTiles = [
    ...bestSellers,
    ...products.filter((p) => !topIds.includes(p.id) && (!stockOn || p.stock_quantity > 0)),
  ].slice(0, tileCount);
  const subtotal = validCart.reduce((sum, c) => sum + cartItemSubtotal(c), 0);
  const discountTyped = parseFloat(discountValue) || 0;
  const discountNum = discountType === "flat" ? Math.min(discountTyped, subtotal) : discountTyped;
  const discountAmount = discountType === "percentage" ? (subtotal * discountNum) / 100 : discountNum;
  const isShopDiscount = shopDiscountValue > 0 && discountType === shopDiscountType && discountNum <= shopDiscountValue;
  const total = Math.max(0, subtotal - discountAmount);

  useEffect(() => {
    if (!amountPaidTouched) setAmountPaid(total.toFixed(2));
  }, [total, amountPaidTouched]);

  // amountPaid holds what the customer handed over. Above the bill it is change
  // to give back, or (for a saved customer, if chosen) kept with the shop:
  // first for their old udhaar, the rest as advance for next time.
  const receivedNum = Math.max(0, parseFloat(amountPaid) || 0);
  const isSavedCustomer = !!customerId && customerId !== "__new__";
  const selectedCustomerDue = isSavedCustomer ? (customerDues[customerId] ?? 0) : 0;
  const selectedCustomerAdvance = isSavedCustomer ? (customerAdvances[customerId] ?? 0) : 0;
  const canPayOldUdhaar = isSavedCustomer && receivedNum > total + 0.005;
  const amountPaidNum = canPayOldUdhaar && extraToUdhaar ? receivedNum : Math.min(receivedNum, total);
  const due = Math.max(0, total - amountPaidNum);
  const extraKept = customerId ? Math.max(0, amountPaidNum - total) : 0;
  const changeDue = Math.max(0, receivedNum - amountPaidNum);

  function resetFormForNextSale() {
    setCart([]);
    setQtyText({});
    setCustomerId("");
    setNewCustomerName("");
    setNewCustomerPhone("");
    setDiscountType(shopDiscountValue > 0 ? shopDiscountType : (firstAllowedDiscount ?? "flat"));
    setDiscountValue(shopDiscountValue > 0 ? String(shopDiscountValue) : "0");
    setPaymentMethod("cash");
    setAmountPaid("0");
    setAmountPaidTouched(false);
    setExtraToUdhaar(false);
    setCustomerQuery("");
    setNotes("");
  }

  async function printOfflineReceipt(label: string, format: "a4" | "thermal") {
    if (!business) return;
    const selectedCustomer = customers.find((c) => c.id === customerId);
    try {
      await generateAndShareInvoice(
        { name: business.name, phone: business.phone, address: business.address, logo_url: business.logo_url },
        customerId === "__new__" && newCustomerName.trim()
          ? { name: newCustomerName.trim(), phone: newCustomerPhone.trim() || null }
          : selectedCustomer
            ? { name: selectedCustomer.name, phone: null }
            : null,
        {
          order_number: `${label} — PENDING SYNC`,
          created_at: new Date().toISOString(),
          subtotal,
          discount: discountAmount,
          total,
          amount_paid: amountPaidNum,
          cashier_name: (session?.user.user_metadata?.full_name as string) ?? null,
        },
        validCart.map((c) => ({
          name: c.name,
          quantity: c.quantity,
          unit_price: c.unit_price,
          subtotal: cartItemSubtotal(c),
          unit_type: c.unit_type,
          unit: c.unit,
          pack_size: c.pack_size,
        })),
        format,
      );
    } catch (e: any) {
      showAlert("Error", e?.message ?? "Could not generate the receipt.");
    }
  }

  async function handleSave(printFormat?: "a4" | "thermal", overLimitOk = false) {
    if (!business || !session) return;
    if (validCart.length === 0)
      return showAlert("No products", "Add at least one product to the order.");
    if (customerId === "__new__" && !newCustomerName.trim()) {
      return showAlert("Missing info", "Enter the new customer's name.");
    }
    if (!customerId && isLessThanAmount(amountPaidNum, total)) {
      return showAlert(
        "Customer required",
        "Walk-in orders must be paid in full. Select a customer to record a partial payment or credit sale.",
      );
    }

    if (discountNum < 0) return showAlert("Discount", "A discount can't be less than 0.");
    if (discountNum > 0 && !isShopDiscount) {
      if (discountType === "percentage") {
        if (!salesRules.discount_percent) return showAlert("Discount", "You are not allowed to give a percentage discount.");
        if (discountNum > 100) return showAlert("Discount", "A discount can't be more than 100%.");
        if (salesRules.discount_percent_max != null && discountNum > salesRules.discount_percent_max)
          return showAlert("Discount", `You can give at most ${salesRules.discount_percent_max}% discount.`);
      } else {
        if (!salesRules.discount_flat) return showAlert("Discount", "You are not allowed to give a discount in rupees.");
        if (discountNum > subtotal) return showAlert("Discount", "The discount can't be more than the order subtotal.");
        if (salesRules.discount_flat_max != null && discountNum > salesRules.discount_flat_max)
          return showAlert("Discount", `You can give at most ${formatCurrency(salesRules.discount_flat_max)} discount.`);
      }
    }
    if (!customerId && amountPaidNum > total + 0.005) {
      return showAlert(
        "Amount paid",
        "The amount paid is more than the order total. For cash, enter the money received in the Cash received box to see the change.",
      );
    }
    if (customerId === "__new__" && amountPaidNum > total + 0.005) {
      return showAlert("Amount paid", "A new customer has no earlier udhaar, so they can pay at most the order total.");
    }
    // Udhaar limit: staff are stopped, the owner is warned.
    const picked = customers.find((c) => c.id === customerId);
    const limit = picked?.credit_limit != null ? Number(picked.credit_limit) : null;
    const dueAfter = selectedCustomerDue + total - amountPaidNum - selectedCustomerAdvance;
    if (limit != null && dueAfter > limit + 0.005 && !overLimitOk) {
      const msg = `This sale takes ${picked?.name}'s udhaar to ${formatCurrency(dueAfter)}, above their limit of ${formatCurrency(limit)}.`;
      if (role !== "Owner") return showAlert("Udhaar limit", msg + " Take more payment, or ask the owner.");
      return showAlert("Udhaar limit", msg, [
        { text: "Cancel", style: "cancel" },
        { text: "Save anyway", onPress: () => handleSave(printFormat, true) },
      ]);
    }

    for (const item of stockOn ? validCart : []) {
      const product = products.find((p) => p.id === item.product_id);
      if (!product) continue;
      const alreadyQueued = isConnected
        ? 0
        : await getQueuedQuantityForProduct(business.id, session.user.id, item.product_id);
      if (item.quantity + alreadyQueued > product.stock_quantity) {
        return showAlert(
          "Not enough stock",
          alreadyQueued > 0
            ? `${item.name} only has ${formatQuantity(product.stock_quantity, product)} in stock as of the last update, and ${formatQuantity(alreadyQueued, item)} is already waiting to sync from another sale on this device.`
            : `${item.name} only has ${formatQuantity(product.stock_quantity, product)} in stock, but ${formatQuantity(item.quantity, item)} ${item.unit_type === "each" && item.quantity === 1 ? "was" : "were"} added.`,
        );
      }
    }

    // One id for this sale whether it goes online now or through the offline
    // queue; the server uses it to never record the same sale twice.
    const clientRef = newLocalId();
    const businessId = business.id;
    const userId = session.user.id;

    // `createdCustomerId` is set when the new customer was already saved
    // online before the connection dropped, so the queue doesn't add them again.
    async function saveOffline(createdCustomerId?: string, connectionDropped = false) {
      setSaving(true);
      const pending = await addPendingOrder(
        businessId,
        userId,
        {
          customerId: createdCustomerId ?? (customerId || null),
          newCustomerName,
          newCustomerPhone,
          discountType,
          discountValue: discountNum,
          notes: notes.trim(),
          items: validCart.map((c) => ({
            product_id: c.product_id,
            product_name: c.name,
            quantity: c.quantity,
            unit_price_override:
              c.unit_type === "pack" ? effectiveUnitPrice(c.quantity, cartItemSubtotal(c), c.unit_price) : c.unit_price,
          })),
          paymentMethod,
          amountPaid: amountPaidNum,
          totalEstimate: total,
        },
        clientRef,
      );
      await refreshOfflineSync();

      if (printFormat) {
        await printOfflineReceipt(pending.local_label, printFormat);
      }
      setSaving(false);
      showAlert(
        "Saved Offline",
        `${connectionDropped ? "The internet connection failed, so this sale was kept on this device. " : ""}${pending.local_label} — ${formatCurrency(total)}. It will sync automatically once you're back online.`,
      );
      resetFormForNextSale();
    }

    if (!isConnected) {
      await saveOffline();
      return;
    }

    setSaving(true);

    let finalCustomerId = customerId || null;
    if (customerId === "__new__" && business) {
      const { data: newCustomer, error: customerError } = await supabase
        .from("customers")
        .insert({
          business_id: business.id,
          name: newCustomerName.trim(),
          phone: newCustomerPhone.trim() || null,
          client_ref: `${clientRef}:customer`,
        })
        .select("id")
        .single();
      if (customerError) {
        setSaving(false);
        if (isNetworkError(customerError)) {
          await saveOffline(undefined, true);
          return;
        }
        showAlert("Error", customerError.message);
        return;
      }
      finalCustomerId = newCustomer.id;
    }

    const { data: orderId, error } = await supabase.rpc("create_order", {
      p_business_id: business.id,
      p_customer_id: finalCustomerId,
      p_discount_type: discountType,
      p_discount_value: discountNum,
      p_notes: notes.trim() || null,
      p_items: validCart.map((c) => ({
        product_id: c.product_id,
        quantity: c.quantity,
        unit_price_override:
          c.unit_type === "pack" ? effectiveUnitPrice(c.quantity, cartItemSubtotal(c), c.unit_price) : c.unit_price,
      })),
      p_payment_method: paymentMethod,
      p_amount_paid: amountPaidNum,
      p_client_ref: clientRef,
    });
    setSaving(false);
    if (error) {
      if (isNetworkError(error)) {
        // The sale may or may not have reached the server. Queuing it with the
        // same clientRef is safe either way: if it did, sync returns that sale.
        await saveOffline(finalCustomerId ?? undefined, true);
        return;
      }
      if (error.message.includes("stock_quantity_check")) {
        showAlert(
          "Not enough stock",
          "One of these items doesn't have enough stock left — someone may have just sold it. Please review the order and try again.",
        );
        return;
      }
      showAlert("Error", error.message);
      return;
    }

    if (business && session) AsyncStorage.removeItem(draftKeyFor(business.id, session.user.id));

    const buyer = customerId === "__new__" ? newCustomerPhone.trim() || null : customers.find((c) => c.id === customerId)?.phone ?? null;
    const { data: saved } = await supabase.from("orders").select("order_number, total").eq("id", orderId).maybeSingle();
    setLastSale({ orderId, number: saved?.order_number ?? "", total: Number(saved?.total ?? total), phone: buyer });
    resetFormForNextSale();
    loadCustomers();
    const format = printFormat ?? (printChoice === "none" ? undefined : printChoice);
    if (format) await printReceipt(orderId, format);
  }

  // The bill as a WhatsApp message to the customer (or any chat).
  async function shareBill(sale: LastSale) {
    const [{ data: order }, { data: items }] = await Promise.all([
      supabase.from("orders").select("order_number, created_at, subtotal, discount, total, amount_paid").eq("id", sale.orderId).maybeSingle(),
      supabase.from("order_items").select("quantity, unit_price, subtotal, products(name, unit_type, unit, pack_size)").eq("order_id", sale.orderId),
    ]);
    if (!order) return;
    const lines = [
      `*${business?.name ?? ""}*`,
      `Bill ${order.order_number} · ${new Date(order.created_at).toLocaleDateString()}`,
      "",
      ...((items as any[]) ?? []).map(
        (i) => `${i.products?.name ?? ""} × ${formatQuantity(Number(i.quantity), i.products ?? { unit_type: "each", unit: null, pack_size: null, pack_price: null })} = ${formatCurrency(i.subtotal)}`,
      ),
      "",
      Number(order.discount) > 0 ? `Discount: -${formatCurrency(order.discount)}` : null,
      `Total: ${formatCurrency(order.total)}`,
      `Paid: ${formatCurrency(order.amount_paid)}`,
      Number(order.total) - Number(order.amount_paid) > 0.005 ? `Baqi: ${formatCurrency(Number(order.total) - Number(order.amount_paid))}` : null,
      "Shukriya!",
    ].filter((l) => l !== null);
    const text = encodeURIComponent(lines.join("\n"));
    const phone = sale.phone ? normalizePakistaniPhone(sale.phone) : null;
    Linking.openURL(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`);
  }

  async function printReceipt(orderId: string, format: "a4" | "thermal") {
    if (!business) return;
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "order_number, created_at, subtotal, discount, total, amount_paid, customers(name, phone), creator:profiles!created_by(full_name)",
      )
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) console.log("Error fetching order for invoice:", orderError.message);
    const { data: items, error: itemsError } = await supabase
      .from("order_items")
      .select("quantity, unit_price, subtotal, products(name, unit_type, unit, pack_size)")
      .eq("order_id", orderId);
    if (itemsError) console.log("Error fetching order items for invoice:", itemsError.message);

    if (order) {
      try {
        await generateAndShareInvoice(
          { name: business.name, phone: business.phone, address: business.address, logo_url: business.logo_url },
          (order as any).customers
            ? { name: (order as any).customers.name, phone: (order as any).customers.phone }
            : null,
          {
            order_number: order.order_number,
            created_at: order.created_at,
            subtotal: order.subtotal,
            discount: order.discount,
            total: order.total,
            amount_paid: order.amount_paid,
            cashier_name: (order as any).creator?.full_name ?? null,
          },
          (items ?? []).map((item: any) => ({
            name: item.products?.name ?? "Product",
            quantity: item.quantity,
            unit_price: item.unit_price,
            subtotal: item.subtotal,
            unit_type: item.products?.unit_type,
            unit: item.products?.unit,
            pack_size: item.products?.pack_size,
          })),
          format,
        );
      } catch (e: any) {
        showAlert("Error", e?.message ?? "Could not generate the receipt.");
      }
    } else {
      showAlert("Order saved", "The order was saved, but the invoice couldn't be generated. You can print it from the order's details screen.");
    }
  }

  // On a phone the total and Save stay in view at the bottom, so a quick sale
  // is: tap the product, tap Save.
  const stickySave = !isDesktop && validCart.length > 0;
  const payLine =
    changeDue > 0.005
      ? { text: `Give back: ${formatCurrency(changeDue)}`, color: theme.colors.text }
      : due > 0.005
        ? { text: `Udhaar on this bill: ${formatCurrency(due)}`, color: theme.colors.warning }
        : extraKept > 0.005
          ? { text: `${formatCurrency(extraKept)} goes to their khata`, color: theme.colors.success }
          : { text: "Paid in full", color: theme.colors.success };

  // Reached by a link or an old bookmark without shop sales in the plan:
  // a bills-only shop goes to its bill screen, anyone else is told why.
  if (!hasModule("sales")) {
    if (hasModule("invoice")) return <Redirect href="/(app)/orders/invoice" />;
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: theme.spacing.lg }}>
        <Text style={{ color: theme.colors.muted, textAlign: "center" }}>Shop sales are not part of your plan. Contact EZBZ to turn them on.</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
    <ScrollView
      contentContainerStyle={[styles.container, isDesktop && styles.desktopContainer, stickySave && { paddingBottom: 120 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={isDesktop ? styles.columnLeft : undefined}>
      {showDraftNote && cart.length > 0 && (
        <View style={styles.draftBar}>
          <Text style={styles.draftText}>Your unfinished sale is back</Text>
          <Pressable
            hitSlop={8}
            onPress={() => {
              resetFormForNextSale();
              setShowDraftNote(false);
            }}
          >
            <Text style={styles.draftAction}>Start over</Text>
          </Pressable>
        </View>
      )}
      {lastSale && (
        <View style={styles.savedCard}>
          <Text style={styles.savedTitle}>{`Sale saved · ${lastSale.number}`}</Text>
          <Text style={styles.savedSub}>{formatCurrency(lastSale.total)}</Text>
          <View style={styles.savedActions}>
            <Button title="Thermal" size="sm" variant="outline" onPress={() => printReceipt(lastSale.orderId, "thermal")} />
            <Button title="A4" size="sm" variant="outline" onPress={() => printReceipt(lastSale.orderId, "a4")} />
            <Button title="WhatsApp bill" size="sm" variant="outline" onPress={() => shareBill(lastSale)} />
            <Button title="Done" size="sm" variant="ghost" onPress={() => setLastSale(null)} />
          </View>
        </View>
      )}

      {held.length > 0 && (
        <Pressable style={styles.heldChip} onPress={() => setShowHeld((v) => !v)}>
          <Text style={styles.heldChipText}>{`Held sales (${held.length})`}</Text>
        </Pressable>
      )}
      {showHeld && (
        <View style={styles.searchResults}>
          {held.map((h) => (
            <View key={h.id} style={[styles.searchRow, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
              <Pressable style={{ flex: 1 }} onPress={() => resumeHeld(h)}>
                <Text style={styles.searchRowText}>{h.label}</Text>
                <Text style={{ color: theme.colors.muted, fontSize: 12 }}>{new Date(h.at).toLocaleTimeString()}</Text>
              </Pressable>
              <Pressable onPress={() => saveHeld(held.filter((x) => x.id !== h.id))} hitSlop={8}>
                <Text style={{ color: theme.colors.error }}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Without the khata module every sale is to a walk-in customer. */}
      {khataOn && <Text style={styles.label}>Customer</Text>}
      {!khataOn ? null : customerId && customerId !== "__new__" ? (
        <View style={[styles.customerChip]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.customerChipName}>{customers.find((c) => c.id === customerId)?.name ?? ""}</Text>
            {selectedCustomerDue > 0 && (
              <Text style={{ color: theme.colors.warning, fontSize: 13 }}>{`Udhaar ${formatCurrency(selectedCustomerDue)}`}</Text>
            )}
          </View>
          <Pressable onPress={() => { setCustomerId(""); setExtraToUdhaar(false); }} hitSlop={8}>
            <Text style={styles.addProductLink}>Change</Text>
          </Pressable>
        </View>
      ) : customerId === "__new__" ? null : (
        <>
          <TextInput
            style={styles.input}
            placeholder="Walk-in · search customer name or phone"
            value={customerQuery}
            onChangeText={setCustomerQuery}
          />
          {customerQuery.trim() !== "" && (
            <View style={[styles.searchResults, { marginTop: -8, marginBottom: theme.spacing.md }]}>
              {customers
                .filter(
                  (c) =>
                    c.name.toLowerCase().includes(customerQuery.toLowerCase()) ||
                    (c.phone ?? "").replace(/\D/g, "").includes(customerQuery.replace(/\D/g, "") || "~"),
                )
                .slice(0, 6)
                .map((c) => (
                  <Pressable
                    key={c.id}
                    style={styles.searchRow}
                    onPress={() => {
                      setCustomerId(c.id);
                      setCustomerQuery("");
                    }}
                  >
                    <Text style={styles.searchRowText}>
                      {c.name}
                      {c.phone ? ` · ${c.phone}` : ""}
                      {(customerDues[c.id] ?? 0) > 0 ? ` · udhaar ${formatCurrency(customerDues[c.id])}` : ""}
                    </Text>
                  </Pressable>
                ))}
              {can(permissions, "customers", "add") && (
                <Pressable
                  style={styles.searchRow}
                  onPress={() => {
                    setCustomerId("__new__");
                    setNewCustomerName(/^[\d\s+-]+$/.test(customerQuery) ? "" : customerQuery.trim());
                    setNewCustomerPhone(/^[\d\s+-]+$/.test(customerQuery) ? customerQuery.trim() : "");
                    setCustomerQuery("");
                  }}
                >
                  <Text style={styles.addProductLink}>{`+ New customer: ${customerQuery.trim()}`}</Text>
                </Pressable>
              )}
            </View>
          )}
        </>
      )}
      {customerId === "__new__" && (
        <View style={styles.newCustomerBox}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 8 }}>
            <Text style={{ color: theme.colors.primary, fontWeight: "500" }}>New customer</Text>
            <Pressable onPress={() => setCustomerId("")} hitSlop={8}>
              <Text style={styles.addProductLink}>Cancel</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.input}
            placeholder="New customer name *"
            value={newCustomerName}
            onChangeText={setNewCustomerName}
          />
          <TextInput
            style={[styles.input, { marginBottom: 0 }]}
            placeholder="Phone (optional)"
            keyboardType="phone-pad"
            value={newCustomerPhone}
            onChangeText={setNewCustomerPhone}
          />
        </View>
      )}

      <View style={styles.labelRow}>
        <Text style={styles.label}>Add Products</Text>
        {canAddProduct && !addingProduct && (
          <Pressable onPress={() => setAddingProduct(true)}>
            <Text style={styles.addProductLink}>+ Add New Product</Text>
          </Pressable>
        )}
      </View>
      {linkCode && (
        <View style={styles.newCustomerBox}>
          <Text style={styles.linkTitle}>{`Which product is barcode ${linkCode}?`}</Text>
          <TextInput
            style={styles.input}
            placeholder="Search products..."
            value={linkSearch}
            onChangeText={setLinkSearch}
            autoFocus
          />
          {products
            .filter((p) => p.name.toLowerCase().includes(linkSearch.trim().toLowerCase()))
            .slice(0, 8)
            .map((p) => (
              <Pressable key={p.id} style={styles.linkRow} disabled={linking} onPress={() => linkBarcode(p)}>
                <Text style={{ color: theme.colors.text, flex: 1 }}>{p.name}</Text>
                <Text style={styles.linkAction}>Add here</Text>
              </Pressable>
            ))}
          <Button
            title="Cancel"
            size="sm"
            variant="ghost"
            onPress={() => {
              setLinkCode(null);
              setLinkSearch("");
            }}
            style={{ marginTop: theme.spacing.sm }}
          />
          <Text style={styles.newProductHint}>Next time this barcode is scanned, that product is added straight away.</Text>
        </View>
      )}
      {addingProduct ? (
        <View style={styles.newCustomerBox}>
          <TextInput
            style={styles.input}
            placeholder="Product name *"
            value={newProductName}
            onChangeText={setNewProductName}
          />
          <View style={{ flexDirection: "row" }}>
            <TextInput
              style={[styles.input, { flex: 1, marginRight: theme.spacing.sm }]}
              placeholder="Selling price *"
              keyboardType="decimal-pad"
              value={newProductPrice}
              onChangeText={setNewProductPrice}
            />
            <TextInput
              style={[styles.input, { width: 90 }]}
              placeholder="Qty"
              keyboardType="number-pad"
              value={newProductQty}
              onChangeText={setNewProductQty}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder="Cost price (optional, for profit reports)"
            keyboardType="decimal-pad"
            value={newProductCost}
            onChangeText={setNewProductCost}
          />
          <BarcodeField value={newProductSku} onChangeText={setNewProductSku} />
          <View style={{ flexDirection: "row" }}>
            <Button
              title={creatingProduct ? "Adding..." : "Add to Order"}
              size="sm"
              loading={creatingProduct}
              onPress={handleAddNewProduct}
              style={{ flex: 1, marginRight: theme.spacing.sm }}
            />
            <Button
              title="Cancel"
              size="sm"
              variant="ghost"
              onPress={() => {
                setAddingProduct(false);
                setNewProductName("");
                setNewProductPrice("");
                setNewProductQty("1");
                setNewProductSku("");
              }}
              style={{ flex: 1 }}
            />
          </View>
          <Text style={styles.newProductHint}>
            This adds it to your Products list too — you can fix the category, cost price, etc. later.
          </Text>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: theme.spacing.md }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="Search or scan products..."
              value={search}
              onChangeText={setSearch}
              blurOnSubmit={false}
              returnKeyType="done"
              onSubmitEditing={() => {
                // Enter (or a USB/Bluetooth barcode scanner) adds the barcode
                // match, else the first name match; an unknown barcode offers
                // to create the product.
                const q = search.trim().toLowerCase();
                if (!q) return;
                const exact = findByCode(q);
                if (exact) {
                  addToCart(exact);
                  setSearch("");
                } else if (filteredProducts[0]) {
                  addToCart(filteredProducts[0]);
                  setSearch("");
                } else if (/^[0-9A-Za-z-]{6,}$/.test(search.trim())) {
                  handleBarcode(search.trim());
                }
              }}
            />
            <ScanButton onPress={() => setScanning(true)} />
          </View>
          <BarcodeScanner
            visible={scanning}
            continuous
            onClose={() => setScanning(false)}
            onScan={handleBarcode}
            summary={{ items: validCart.length, total: formatCurrency(subtotal) }}
          />
          {search.length === 0 && quickTiles.length > 0 && (
            <View style={styles.tiles}>
              {quickTiles.map((p) => (
                  <Pressable key={p.id} style={styles.tile} onPress={() => addToCart(p)}>
                    <Text style={styles.tileName} numberOfLines={2}>{p.name}</Text>
                    <Text style={styles.tilePrice}>{formatCurrency(p.selling_price)}</Text>
                  </Pressable>
                ))}
            </View>
          )}
          {(search.length > 0 || isDesktop) && (
            <View style={styles.searchResults}>
              {filteredProducts.slice(0, isDesktop ? 40 : 5).map((p) => (
                <Pressable
                  key={p.id}
                  style={styles.searchRow}
                  onPress={() => {
                    addToCart(p);
                    setSearch("");
                  }}
                >
                  <Text style={styles.searchRowText}>
                    {p.name} — {formatCurrency(p.selling_price)}
                    {p.unit_type === "weight" ? `/${p.unit}` : p.unit_type === "pack" ? `/${p.unit}` : ""}
                    {stockOn ? ` (${formatQuantity(p.stock_quantity, p)} in stock)` : ""}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}

      </View>

      <View style={isDesktop ? styles.columnRight : undefined}>
      <Text style={styles.label}>Order Items</Text>
      {cart.length === 0 ? (
        <Text style={styles.empty}>No products added yet.</Text>
      ) : (
        cart.map((item) => {
          const subtotalAmt = cartItemSubtotal(item);
          const pack = item.unit_type === "pack" ? splitPacks(item.quantity, item.pack_size ?? 1) : null;
          return (
            <View key={item.product_id} style={styles.cartRow}>
              <View style={styles.cartRowTop}>
                <Text style={styles.cartName}>{item.name}</Text>
                <Pressable style={styles.removeButton} onPress={() => removeFromCart(item.product_id)}>
                  <Text style={styles.removeButtonText}>✕</Text>
                </Pressable>
              </View>

              <View style={styles.cartRowBottom}>
                <View>
                  {item.quantity !== 1 || !salesRules.price || item.unit_type === "pack" ? (
                    <Text style={styles.cartSubtotal}>{formatCurrency(subtotalAmt)}</Text>
                  ) : null}
                  {salesRules.price && item.unit_type !== "pack" && (
                    <View style={styles.priceRow}>
                      <Text style={styles.priceLabel}>Rs.</Text>
                      <TextInput
                        style={styles.priceInput}
                        keyboardType="decimal-pad"
                        value={priceText[item.product_id] ?? String(item.unit_price)}
                        onChangeText={(v) => setItemPrice(item.product_id, v)}
                        onBlur={() =>
                          setPriceText((prev) => {
                            const { [item.product_id]: _omit, ...rest } = prev;
                            return rest;
                          })
                        }
                        selectTextOnFocus
                      />
                      <Text style={styles.priceLabel}>{item.unit_type === "weight" ? `/${item.unit}` : "each"}</Text>
                    </View>
                  )}
                </View>

                {item.unit_type === "each" && (
                  <View style={styles.qtyRow}>
                    <Pressable style={styles.qtyButton} onPress={() => changeQuantity(item.product_id, -1)}>
                      <Text style={styles.qtyButtonText}>−</Text>
                    </Pressable>
                    <TextInput
                      style={styles.qtyInput}
                      keyboardType="number-pad"
                      value={qtyText[item.product_id] ?? String(item.quantity)}
                      onChangeText={(v) => setQuantityText(item.product_id, v)}
                      onBlur={() => clearQuantityText(item.product_id)}
                      selectTextOnFocus
                    />
                    <Pressable style={styles.qtyButton} onPress={() => changeQuantity(item.product_id, 1)}>
                      <Text style={styles.qtyButtonText}>+</Text>
                    </Pressable>
                  </View>
                )}

                {item.unit_type === "weight" && (
                  <View style={styles.qtyRow}>
                    <TextInput
                      style={[styles.qtyInput, { width: 64 }]}
                      keyboardType="decimal-pad"
                      value={qtyText[item.product_id] ?? String(item.quantity)}
                      onChangeText={(v) => setQuantityText(item.product_id, v)}
                      onBlur={() => clearQuantityText(item.product_id)}
                      selectTextOnFocus
                    />
                    <Text style={styles.unitSuffix}>{item.unit}</Text>
                  </View>
                )}

                {item.unit_type === "pack" && pack && (
                  <View>
                    <View style={styles.packStepperRow}>
                      <Pressable style={styles.qtyButton} onPress={() => changePackCount(item.product_id, -1)}>
                        <Text style={styles.qtyButtonText}>−</Text>
                      </Pressable>
                      <Text style={styles.packStepperValue}>
                        {pack.packs} pack{pack.packs === 1 ? "" : "s"}
                      </Text>
                      <Pressable style={styles.qtyButton} onPress={() => changePackCount(item.product_id, 1)}>
                        <Text style={styles.qtyButtonText}>+</Text>
                      </Pressable>
                    </View>
                    <View style={styles.packStepperRow}>
                      <Pressable style={styles.qtyButton} onPress={() => changeQuantity(item.product_id, -1)}>
                        <Text style={styles.qtyButtonText}>−</Text>
                      </Pressable>
                      <Text style={styles.packStepperValue}>
                        {pack.loose} {item.unit}
                        {pack.loose === 1 ? "" : "s"}
                      </Text>
                      <Pressable style={styles.qtyButton} onPress={() => changeQuantity(item.product_id, 1)}>
                        <Text style={styles.qtyButtonText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            </View>
          );
        })
      )}

      {/* Checkout: total, what the customer gave, and what that means. */}
      <View style={styles.summary}>
        {discountAmount > 0 && (
          <>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Subtotal</Text>
              <Text style={styles.summaryValue}>{formatCurrency(subtotal)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {discountType === "percentage" ? `Discount (${discountNum}%)` : "Discount"}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable onPress={() => setDiscountValue("0")} hitSlop={8} accessibilityLabel="Remove discount">
                  <Text style={styles.removeDiscount}>Remove</Text>
                </Pressable>
                <Text style={styles.summaryValue}>{`- ${formatCurrency(discountAmount)}`}</Text>
              </View>
            </View>
          </>
        )}
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabelBold}>Total</Text>
          <Text style={styles.summaryValueBold}>{formatCurrency(total)}</Text>
        </View>
      </View>

      <Text style={styles.label}>Customer gave (Rs.)</Text>
      <TextInput
        style={[styles.input, { fontSize: 20, fontWeight: "600" }]}
        placeholder="Customer gave (Rs.)"
        keyboardType="decimal-pad"
        value={amountPaid}
        onChangeText={(v) => {
          setAmountPaidTouched(true);
          setAmountPaid(v);
        }}
        selectTextOnFocus
      />
      <SegmentedControl options={PAYMENT_METHODS} value={paymentMethod} onChange={setPaymentMethod} />

      {canPayOldUdhaar && (
        <View style={{ marginBottom: theme.spacing.sm }}>
          <Text style={styles.fieldHint}>{`${formatCurrency(receivedNum - total)} more than the bill:`}</Text>
          <SegmentedControl
            options={[
              { label: "Give change", value: "change" },
              { label: "Keep in their khata", value: "udhaar" },
            ]}
            value={extraToUdhaar ? "udhaar" : "change"}
            onChange={(v) => setExtraToUdhaar(v === "udhaar")}
          />
        </View>
      )}

      {/* One plain line saying what happens with the money. */}
      {validCart.length === 0 ? null : changeDue > 0.005 ? (
        <Text style={styles.changeText}>{`Give back: ${formatCurrency(changeDue)}`}</Text>
      ) : due > 0.005 ? (
        <Text style={[styles.changeText, { color: theme.colors.warning }]}>{`Udhaar on this bill: ${formatCurrency(due)}`}</Text>
      ) : extraKept > 0.005 ? (
        <Text style={[styles.changeText, { color: theme.colors.success }]}>{`${formatCurrency(extraKept)} goes to their khata`}</Text>
      ) : (
        <Text style={[styles.changeText, { color: theme.colors.success }]}>Paid in full</Text>
      )}
      {(selectedCustomerDue > 0 || selectedCustomerAdvance > 0) && (
        <Text style={styles.fieldHint}>
          {selectedCustomerAdvance > 0
            ? `Their khata: ${formatCurrency(selectedCustomerAdvance)} advance (used for any udhaar).`
            : `Their khata: ${formatCurrency(selectedCustomerDue)} udhaar from before.`}
        </Text>
      )}

      <Pressable onPress={() => setShowExtras((v) => !v)} hitSlop={6} style={{ marginVertical: theme.spacing.sm }}>
        <Text style={{ color: theme.colors.primary, fontWeight: "600" }}>
          {showExtras ? "− Hide discount, note, printing" : "+ Discount, note, printing"}
        </Text>
      </Pressable>
      {showExtras && (
        <View>
          {discountOptions.length > 0 && (
            <>
              <Text style={styles.label}>Discount</Text>
              <SegmentedControl options={discountOptions} value={discountType} onChange={setDiscountType} />
              <TextInput
                style={styles.input}
                placeholder="Discount amount"
                keyboardType="decimal-pad"
                value={discountValue}
                onChangeText={setDiscountValue}
              />
              {discountType === "flat" && salesRules.discount_flat_max != null && (
                <Text style={styles.fieldHint}>You can give up to {formatCurrency(salesRules.discount_flat_max)}</Text>
              )}
              {discountType === "percentage" && salesRules.discount_percent_max != null && (
                <Text style={styles.fieldHint}>You can give up to {salesRules.discount_percent_max}%</Text>
              )}
            </>
          )}
          <TextInput
            style={[styles.input, { height: 70 }]}
            placeholder="Notes (optional)"
            multiline
            value={notes}
            onChangeText={setNotes}
          />
          <Text style={styles.label}>Bill after saving</Text>
          <SegmentedControl
            options={PRINT_OPTIONS}
            value={printChoice}
            onChange={(v) => {
              setPrintChoice(v);
              AsyncStorage.setItem(PRINT_KEY, v).catch(() => {});
            }}
          />
        </View>
      )}
      {!stickySave && (
      <View style={{ flexDirection: "row", gap: 8, marginTop: theme.spacing.sm }}>
        <Button
          title={saving ? "Saving..." : isConnected ? "Save sale" : "Save sale (offline)"}
          onPress={() => handleSave()}
          loading={saving}
          style={{ flex: 1 }}
        />
        {cart.length > 0 && <Button title="Hold" variant="outline" onPress={holdSale} />}
      </View>
      )}

      {!isConnected && (
        <Text style={styles.hint}>
          You&apos;re offline — this sale will be saved on this device and synced automatically once you&apos;re back online.
        </Text>
      )}
      </View>
    </ScrollView>
    {stickySave && (
      <View style={styles.saveBar}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.saveBarTotal} numberOfLines={1}>{formatCurrency(total)}</Text>
          <Text style={[styles.saveBarSub, { color: payLine.color }]} numberOfLines={1}>{payLine.text}</Text>
        </View>
        <Button title="Hold" variant="outline" onPress={holdSale} />
        <Button
          title={saving ? "Saving..." : isConnected ? "Save sale" : "Save (offline)"}
          onPress={() => handleSave()}
          loading={saving}
          style={{ minWidth: 128 }}
        />
      </View>
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  draftBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 12,
    marginBottom: theme.spacing.md,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  draftText: { flex: 1, color: theme.colors.text, fontSize: 14 },
  draftAction: { color: theme.colors.primary, fontWeight: "600", fontSize: 14 },
  saveBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 12,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  saveBarTotal: { fontSize: 20, fontWeight: "700", color: theme.colors.text },
  saveBarSub: { fontSize: 13, fontWeight: "600", marginTop: 2 },
  removeDiscount: { color: theme.colors.error, fontSize: 12, fontWeight: "600" },
  linkTitle: { fontWeight: "700", color: theme.colors.text, marginBottom: theme.spacing.sm },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  linkAction: { color: theme.colors.primary, fontWeight: "600" },
  savedCard: { backgroundColor: "#DCFCE7", borderRadius: 12, padding: 14, marginBottom: theme.spacing.md },
  savedTitle: { color: "#15803D", fontWeight: "600", fontSize: 15 },
  savedSub: { color: "#15803D", marginTop: 2 },
  savedActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  heldChip: { alignSelf: "flex-start", backgroundColor: theme.colors.raised, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, marginBottom: theme.spacing.sm },
  heldChipText: { color: theme.colors.text, fontWeight: "500" },
  customerChip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  customerChipName: { fontWeight: "600", color: theme.colors.text },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: theme.spacing.md },
  tile: {
    width: "31%",
    minHeight: 72,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: 8,
    backgroundColor: theme.colors.surface,
    justifyContent: "space-between",
  },
  tileName: { color: theme.colors.text, fontSize: 14, fontWeight: "600" },
  tilePrice: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 4 },
  fieldHint: { color: theme.colors.muted, fontSize: 13, marginTop: -8, marginBottom: theme.spacing.md },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  priceLabel: { color: theme.colors.muted, fontSize: 12 },
  priceInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    width: 72,
    fontSize: 13,
    backgroundColor: theme.colors.surface,
  },
  container: { padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  // Desktop: products on the left, the cart and payment on the right.
  desktopContainer: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing.lg },
  columnLeft: { flex: 1, minWidth: 0 },
  columnRight: { flex: 1, minWidth: 0 },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
    marginTop: theme.spacing.md,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: theme.spacing.md,
  },
  addProductLink: { color: theme.colors.primary, fontWeight: "600", fontSize: 13 },
  newProductHint: { color: theme.colors.muted, fontSize: 11, marginTop: theme.spacing.xs },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  newCustomerBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  searchResults: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    marginBottom: theme.spacing.sm,
  },
  searchRow: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  searchRowText: { color: theme.colors.text },
  empty: { color: theme.colors.muted, marginBottom: theme.spacing.sm },
  cartRow: {
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  cartRowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cartRowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: theme.spacing.xs,
  },
  cartName: { color: theme.colors.text, fontWeight: "600", flex: 1 },
  qtyRow: { flexDirection: "row", alignItems: "center" },
  packStepperRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  packStepperValue: { width: 90, textAlign: "center", color: theme.colors.text, fontWeight: "600", fontSize: 12 },
  unitSuffix: { marginLeft: theme.spacing.xs, color: theme.colors.muted, fontWeight: "600" },
  qtyButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  qtyButtonText: { fontSize: 20, fontWeight: "700", color: theme.colors.text },
  qtyInput: {
    width: 48,
    marginHorizontal: theme.spacing.xs,
    textAlign: "center",
    fontWeight: "600",
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingVertical: 10,
  },
  cartSubtotal: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  removeButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: theme.spacing.xs,
  },
  removeButtonText: { color: theme.colors.error, fontSize: 18, fontWeight: "700" },
  discountRow: { flexDirection: "row", marginTop: theme.spacing.md },
  summary: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: theme.spacing.xs },
  summaryLabel: { color: theme.colors.muted },
  summaryValue: { color: theme.colors.text },
  summaryLabelBold: { color: theme.colors.text, fontWeight: "700" },
  summaryValueBold: { color: theme.colors.text, fontWeight: "700" },
  hint: { color: theme.colors.muted, fontSize: 12, textAlign: "center", marginTop: theme.spacing.sm },
  changeBox: { marginBottom: theme.spacing.sm },
  changeText: { color: theme.colors.success, fontWeight: "700", fontSize: 16, marginTop: theme.spacing.xs },
});
