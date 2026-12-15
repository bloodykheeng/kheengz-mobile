import { useEffect, useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Controller, useFieldArray, useForm, useWatch, type Control, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { ugx } from "@/lib/format";
import { ulid } from "@/lib/ulid";
import type { CatalogueKit, SaleProduct, SaleVariant } from "@/lib/types";
import { getKit, getProduct } from "@/db/local";
import { refreshKit, saveProduct, type ProductDraft } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { StepBar, StepFooter } from "@/components/ui/Steps";
import { FormTextField } from "@/components/ui/TextField";

/** The API's limits (Product::MAX_OPTIONS, MAX_VARIANTS; ProductVariant::MAX_PRICE_BREAKS). */
const MAX_OPTIONS = 3;
const MAX_VARIANTS = 100;
const MAX_BREAKS = 5;

const STEPS = ["Basics", "Details", "Prices"];
/** Which step each field is on, to mark the steps with mistakes and go to the first. */
const STEP_OF: Record<string, number> = { shopId: 0, name: 0, categoryId: 0, description: 0, sectionIds: 0, collectOnly: 0, attrs: 1, options: 2, variants: 2 };

const money = (s: string) => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));
const isWhole = (n: number | null) => n !== null && Number.isInteger(n);

const variantSchema = z.object({
  key: z.string(),
  id: z.string().optional(),
  values: z.array(z.string()),
  price: z.string(),
  compare: z.string(),
  unitId: z.string().min(1, "Choose how it is sold."),
  sku: z.string().max(60, "Keep it under 60 characters."),
  barcode: z.string().max(60, "Keep it under 60 characters.").regex(/^[0-9A-Za-z-]*$/, "Letters, numbers and dashes only."),
  trackStock: z.boolean(),
  lowStock: z.string(),
  active: z.boolean(),
  weight: z.number().nullable(),
  breaks: z.array(z.object({ min: z.string(), price: z.string() })).max(MAX_BREAKS, `At most ${MAX_BREAKS} bulk prices.`),
});

function makeSchema(kit: CatalogueKit | null) {
  return z
    .object({
      shopId: z.string().min(1, "Choose the shop."),
      name: z.string().trim().min(2, "Give it a name buyers will recognise.").max(150, "Keep it under 150 characters."),
      categoryId: z.string().min(1, "Choose the category buyers will find it under."),
      description: z.string().max(5000, "Keep it under 5,000 characters."),
      collectOnly: z.boolean(),
      sectionIds: z.array(z.string()),
      attrs: z.array(z.object({ id: z.string(), optionId: z.string(), number: z.string(), text: z.string().max(120, "Keep it under 120 characters.") })),
      options: z
        .array(z.object({ name: z.string().trim().min(1, "Enter the option name.").max(40, "Keep it under 40 characters."), values: z.array(z.string()).min(1, "Add at least one value.") }))
        .max(MAX_OPTIONS, `At most ${MAX_OPTIONS} options.`),
      variants: z.array(variantSchema).min(1, "Set a price.").max(MAX_VARIANTS, `At most ${MAX_VARIANTS} combinations: use fewer values.`),
    })
    .superRefine((v, ctx) => {
      const names = v.options.map((o) => o.name.trim().toLowerCase());
      names.forEach((n, i) => {
        if (n && names.indexOf(n) !== i) ctx.addIssue({ code: "custom", path: ["options", i, "name"], message: "Two options have this name." });
      });
      v.attrs.forEach((a, i) => {
        if (a.number.trim() !== "" && !(Number(a.number) >= 0)) ctx.addIssue({ code: "custom", path: ["attrs", i, "number"], message: "Enter a number." });
      });
      const skus = v.variants.map((x) => x.sku.trim().toLowerCase());
      v.variants.forEach((x, i) => {
        const price = money(x.price);
        if (!isWhole(price) || (price ?? 0) < 1) ctx.addIssue({ code: "custom", path: ["variants", i, "price"], message: "Set a price in whole shillings." });
        const compare = money(x.compare);
        if (compare !== null && (!isWhole(compare) || compare <= (price ?? 0))) ctx.addIssue({ code: "custom", path: ["variants", i, "compare"], message: "The was-price must be above the price, or left empty." });
        if (x.lowStock.trim() !== "" && !(Number(x.lowStock) >= 0)) ctx.addIssue({ code: "custom", path: ["variants", i, "lowStock"], message: "Enter a number, or leave it empty." });
        if (skus[i] && skus.indexOf(skus[i]) !== i) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "Two options have this SKU." });
        const unit = kit?.units.find((u) => u.id === x.unitId);
        let last = price ?? 0;
        let lastMin = 1;
        [...x.breaks]
          .map((b, j) => ({ ...b, j }))
          .sort((a, b) => Number(a.min) - Number(b.min))
          .forEach((b) => {
            const min = Number(b.min);
            const each = money(b.price);
            if (!(min > 1)) ctx.addIssue({ code: "custom", path: ["variants", i, "breaks", b.j, "min"], message: "From 2 or more." });
            else if (unit && !unit.allows_decimals && !Number.isInteger(min)) ctx.addIssue({ code: "custom", path: ["variants", i, "breaks", b.j, "min"], message: `Whole ${unit.plural} only.` });
            else if (min === lastMin) ctx.addIssue({ code: "custom", path: ["variants", i, "breaks", b.j, "min"], message: "Two bulk prices start here." });
            if (!isWhole(each) || (each ?? 0) < 1 || (each ?? 0) >= last) ctx.addIssue({ code: "custom", path: ["variants", i, "breaks", b.j, "price"], message: "Each bulk price must be less than the one before it." });
            last = each ?? last;
            lastMin = min;
          });
      });
    });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;
type VariantValues = Values["variants"][number];

/** Every combination of the options' values, in order ("Red / 10 L", "Red / 20 L", ...); one with no options. */
function combinations(options: Values["options"]): string[][] {
  return options.reduce<string[][]>((all, o) => all.flatMap((c) => o.values.map((v) => [...c, v])), [[]]);
}

const keyOf = (values: string[]) => values.map((v) => v.trim().toLowerCase()).join("\u001f");

/** A category's details: its parents' first, then its own, each once (Category::effectiveAttributes). */
function detailsFor(kit: CatalogueKit, categoryId: string): { id: string; is_required: boolean }[] {
  const byId = new Map(kit.categories.map((c) => [c.id, c]));
  const lineage: string[] = [];
  for (let id: string | null = categoryId; id && lineage.length < 10; id = byId.get(id)?.parent_id ?? null) lineage.unshift(id);
  const seen = new Set<string>();
  return lineage.flatMap((id) => byId.get(id)?.attributes ?? []).filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
}

/**
 * Add or edit a product on the phone (plan step 3), offline too, in three steps the person moves between freely:
 * Basics (shop, name, category, description, sections), Details (what the category asks, which buyers filter by) and
 * Prices (options like Size or Colour, and each combination's price, unit, stock, SKU and bulk prices). Every mistake
 * shows under its box (zod and react-hook-form). Saved on the phone at once and sent quietly; a new product is a draft
 * until it has a photo and is put on sale.
 */
export default function EditProduct() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const p = usePalette();
  const dialog = useDialog();
  const kit = useLocalRead("catalogue-kit", getKit);
  const existing = useMemo(() => (id ? getProduct(id) : null), [id]);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState<number[]>([0]);
  const [pickingCategory, setPickingCategory] = useState(false);
  const [kitError, setKitError] = useState(false);
  const schema = useMemo(() => makeSchema(kit), [kit]);

  // The lists are downloaded again when the form opens online, so a new category or unit is there.
  useEffect(() => {
    refreshKit(true).catch(() => setKitError(true));
  }, []);

  const defaultUnit = kit?.units.find((u) => u.name === "piece")?.id ?? kit?.units[0]?.id ?? "";
  const { control, handleSubmit, setValue, getValues, formState: { errors, isSubmitted, isDirty } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: existing ? fromProduct(existing) : { shopId: kit?.shops.length === 1 ? kit.shops[0].id : "", name: "", categoryId: "", description: "", collectOnly: false, sectionIds: [], attrs: [], options: [], variants: [blankVariant([], defaultUnit)] },
    mode: "onTouched",
  });
  const options = useFieldArray({ control, name: "options" });
  const variants = useFieldArray({ control, name: "variants", keyName: "_key" });
  const values = useWatch({ control });
  const shop = kit?.shops.find((s) => s.id === values.shopId) ?? null;
  const category = kit?.categories.find((c) => c.id === values.categoryId) ?? null;
  const wrongSteps = new Set(Object.keys(errors).map((k) => STEP_OF[k] ?? 0));
  const [leaving, setLeaving] = useState(false);
  // Back with changes not saved asks first: typing is never lost to a stray tap.
  const stopGuard = usePreventRemove(isDirty && !leaving, ({ repeat }) => {
    void dialog
      .confirm({ title: "Discard your changes?", message: "What you typed in this product is not saved.", confirmLabel: "Discard", cancelLabel: "Keep editing", danger: true })
      .then((yes) => {
        if (!yes) return;
        setLeaving(true);
        repeat();
      });
  });

  const go = (i: number) => {
    setStep(i);
    setSeen((s) => (s.includes(i) ? s : [...s, i]));
  };

  /** The combinations follow the options: one kept keeps its price and stock, a new one starts from the first. */
  const rebuild = (opts: Values["options"]) => {
    const now = getValues("variants");
    const template = now[0] ?? blankVariant([], defaultUnit);
    const filled = opts.filter((o) => o.values.length > 0);
    if (filled.length === 0) {
      // No options: one price, the first one kept (with its id, so its stock stays).
      setValue("variants", [{ ...template, values: [] }], { shouldValidate: isSubmitted });
      return;
    }
    const byKey = new Map(now.map((v) => [keyOf(v.values), v]));
    // The single price before any option becomes the first combination, keeping its id and stock.
    let lone = now.length === 1 && now[0].values.length === 0 ? now[0] : null;
    const next = combinations(filled).map((vals) => {
      const kept = byKey.get(keyOf(vals));
      if (kept) return { ...kept, values: vals };
      if (lone) {
        const first = { ...lone, values: vals };
        lone = null;
        return first;
      }
      return { ...blankVariant(vals, template.unitId), price: template.price, trackStock: template.trackStock, lowStock: template.lowStock };
    });
    setValue("variants", next, { shouldValidate: isSubmitted });
  };

  const chooseCategory = (categoryId: string) => {
    setValue("categoryId", categoryId, { shouldValidate: true });
    if (kit) {
      const kept = new Map(getValues("attrs").map((a) => [a.id, a]));
      setValue("attrs", detailsFor(kit, categoryId).map((d) => kept.get(d.id) ?? { id: d.id, optionId: "", number: "", text: "" }));
    }
    setPickingCategory(false);
  };

  const save = handleSubmit(
    async (v) => {
      if (!kit || !shop) return;
      const productId = existing?.id ?? ulid();
      const draft: ProductDraft = {
        name: v.name.trim(),
        category_id: v.categoryId,
        description: v.description.trim() || null,
        collect_only: v.collectOnly,
        section_ids: v.sectionIds.filter((s) => shop.sections.some((x) => x.id === s)),
        attributes: v.attrs
          .filter((a) => a.optionId || a.number.trim() || a.text.trim())
          .map((a) => ({ attribute_id: a.id, option_id: a.optionId || null, number: a.number.trim() || null, text: a.text.trim() || null })),
        options: v.options.map((o) => ({ name: o.name.trim(), values: o.values })),
        variants: v.variants.map((x) => ({
          ...(x.id ? { id: x.id } : {}),
          option_values: x.values,
          sku: x.sku.trim() || null,
          barcode: x.barcode.trim() || null,
          unit_id: x.unitId,
          price: money(x.price) ?? 0,
          compare_at_price: money(x.compare),
          weight_grams: x.weight,
          is_active: x.active,
          track_stock: x.trackStock,
          low_stock_at: x.lowStock.trim() || null,
          price_breaks: x.breaks.map((b) => ({ min_quantity: String(Number(b.min)), unit_price: money(b.price) ?? 0 })),
        })),
      };
      const preview = previewOf(productId, draft, existing, kit, shop, category?.name ?? "");
      if (!existing) {
        const ok = await dialog.confirm({ title: `Add ${draft.name}?`, message: "It is saved as a draft on this phone now and sent to Kheengz, now or when the network is back. Add a photo, then put it on sale.", confirmLabel: "Add product" });
        if (!ok) return;
      }
      saveProduct(shop.id, draft, preview, existing ? `Changes to ${draft.name}` : `New product: ${draft.name}`);
      setLeaving(true);
      stopGuard();
      if (existing) router.back();
      else router.replace({ pathname: "/products/[id]", params: { id: productId } });
    },
    (found: FieldErrors<Values>) => go(Math.min(...Object.keys(found).map((k) => STEP_OF[k] ?? 0))),
  );

  if (!kit) {
    return (
      <View style={[styles.centre, { backgroundColor: p.background }]}>
        <Stack.Screen options={{ title: existing ? "Edit product" : "Add product" }} />
        <Text style={{ color: p.muted, textAlign: "center" }}>{kitError ? "Connect to the internet once, so this phone can get the categories and units for products. After that it works offline." : "Getting the categories and units..."}</Text>
      </View>
    );
  }

  const details = values.categoryId ? detailsFor(kit, values.categoryId) : [];

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: p.background }]}>
      <Stack.Screen options={{ title: existing ? `Edit ${existing.name}` : "Add product" }} />
      <StepBar steps={STEPS.map((title, i) => ({ title, wrong: isSubmitted && wrongSteps.has(i), seen: seen.includes(i) }))} current={step} onGo={go} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {step === 0 && (
            <>
              {kit.shops.length > 1 && !existing && (
                <Controller
                  control={control}
                  name="shopId"
                  render={({ field, fieldState }) => (
                    <Field label="Shop" error={fieldState.error?.message}>
                      <View style={styles.chips}>
                        {kit.shops.map((s) => (
                          <Chip key={s.id} label={s.name} on={field.value === s.id} wrong={!!fieldState.error} onPress={() => field.onChange(s.id)} />
                        ))}
                      </View>
                    </Field>
                  )}
                />
              )}
              <FormTextField control={control} name="name" label="Product name" placeholder="Enter the product name" autoCapitalize="sentences" />
              <Controller
                control={control}
                name="categoryId"
                render={({ fieldState }) => (
                  <Field label="Category" hint="Where buyers find it on Kheengz." error={fieldState.error?.message}>
                    <Pressable
                      onPress={() => setPickingCategory(true)}
                      accessibilityRole="button"
                      accessibilityLabel={category ? `Category: ${category.path}. Change it` : "Choose the category"}
                      style={[styles.select, { borderColor: fieldState.error ? p.danger : p.border, backgroundColor: p.card }]}
                    >
                      <Text style={{ color: category ? p.text : p.muted, flex: 1 }} numberOfLines={2}>
                        {category?.path ?? "Choose the category"}
                      </Text>
                      <Icon name="chevronRight" size={20} color={p.muted} />
                    </Pressable>
                  </Field>
                )}
              />
              <FormTextField control={control} name="description" label="Description (optional)" placeholder="Enter a description" hint="What it is made of, its size and what it is good for." multiline numberOfLines={4} />
              {shop && (
                <Controller
                  control={control}
                  name="sectionIds"
                  render={({ field }) => (
                    <Field label="Sections in your shop (optional)" hint="Your own groups, shown as the menu of your shop's page. A product can be in more than one.">
                      <View style={styles.chips}>
                        {shop.sections.map((s) => {
                          const on = field.value.includes(s.id);
                          return <Chip key={s.id} label={s.path ?? s.name} on={on} onPress={() => field.onChange(on ? field.value.filter((x) => x !== s.id) : [...field.value, s.id])} />;
                        })}
                        <NewSection shopId={shop.id} onMade={(made) => field.onChange([...field.value, made])} />
                      </View>
                    </Field>
                  )}
                />
              )}
              <Controller
                control={control}
                name="collectOnly"
                render={({ field }) => <Toggle label="Collect only" hint="Buyers pick it up at the shop; it is not delivered." value={field.value} onChange={field.onChange} />}
              />
            </>
          )}

          {step === 1 && (
            <>
              {!values.categoryId ? (
                <Notice tone="info">Choose the category first (step 1): its details show here.</Notice>
              ) : details.length === 0 ? (
                <Text style={{ color: p.muted }}>{`${category?.name ?? "This category"} asks for no details. Go on to Prices.`}</Text>
              ) : (
                <>
                  <Text style={{ color: p.muted }}>Buyers filter by these. Details marked required are needed before it goes on sale.</Text>
                  {details.map((d) => {
                    const attr = kit.attributes.find((a) => a.id === d.id);
                    const index = (values.attrs ?? []).findIndex((a) => a?.id === d.id);
                    if (!attr || index < 0) return null;
                    const label = `${attr.name}${attr.unit ? ` (${attr.unit})` : ""}${d.is_required ? " · required" : ""}`;
                    return attr.input_type === "List" ? (
                      <Controller
                        key={d.id}
                        control={control}
                        name={`attrs.${index}.optionId`}
                        render={({ field }) => (
                          <Field label={label}>
                            <View style={styles.chips}>
                              {attr.options.map((o) => (
                                <Chip key={o.id} label={o.value} on={field.value === o.id} onPress={() => field.onChange(field.value === o.id ? "" : o.id)} />
                              ))}
                            </View>
                          </Field>
                        )}
                      />
                    ) : attr.input_type === "Number" ? (
                      <FormTextField key={d.id} control={control} name={`attrs.${index}.number`} label={label} keyboardType="decimal-pad" transform={(t) => t.replace(/[^0-9.]/g, "")} placeholder={`Enter the ${attr.name.toLowerCase()}`} hint={attr.hint ?? undefined} />
                    ) : (
                      <FormTextField key={d.id} control={control} name={`attrs.${index}.text`} label={label} placeholder={`Enter the ${attr.name.toLowerCase()}`} hint={attr.hint ?? undefined} />
                    );
                  })}
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <Text style={[styles.section, { color: p.muted }]}>OPTIONS</Text>
              <Text style={{ color: p.muted }}>Does it come in sizes, colours or other choices? Add them, and each combination gets its own price and stock.</Text>
              {options.fields.map((o, i) => (
                <OptionEditor
                  key={o.id}
                  control={control}
                  index={i}
                  onChange={() => rebuild(getValues("options"))}
                  onRemove={() => {
                    options.remove(i);
                    rebuild(getValues("options"));
                  }}
                />
              ))}
              {typeof errors.options?.message === "string" && <Text style={{ color: p.danger }}>{errors.options.message}</Text>}
              {options.fields.length < MAX_OPTIONS && (
                <Button
                  variant="secondary"
                  icon="plus"
                  label={options.fields.length ? "Add another option" : "Add an option"}
                  onPress={() => {
                    options.append({ name: "", values: [] });
                  }}
                />
              )}

              <Text style={[styles.section, { color: p.muted }]}>{variants.fields.length > 1 ? `PRICES (${variants.fields.length} COMBINATIONS)` : "PRICE"}</Text>
              {typeof errors.variants?.message === "string" && <Text style={{ color: p.danger }}>{errors.variants.message}</Text>}
              {variants.fields.map((v, i) => (
                <VariantEditor key={v._key} control={control} index={i} kit={kit} title={v.values.length ? v.values.join(" / ") : null} />
              ))}
            </>
          )}
        </ScrollView>
        <StepFooter
          summary={<Text style={{ color: p.muted, fontSize: 13 }}>{`Step ${step + 1} of ${STEPS.length}${values.variants?.length ? ` · ${values.variants.length === 1 ? ugx(money(values.variants[0]?.price ?? "") ?? 0) : `${values.variants.length} combinations`}` : ""}`}</Text>}
          onBack={step > 0 ? () => go(step - 1) : undefined}
          next={step < STEPS.length - 1 ? <Button label="Next" onPress={() => go(step + 1)} /> : <Button label={existing ? "Save changes" : "Add product"} onPress={() => void save()} />}
        />
      </KeyboardAvoidingView>

      {pickingCategory && <CategoryPicker kit={kit} shop={shop ?? (kit.shops.length === 1 ? kit.shops[0] : null)} current={values.categoryId ?? ""} onPick={chooseCategory} onClose={() => setPickingCategory(false)} />}
    </SafeAreaView>
  );
}

function blankVariant(values: string[], unitId: string): VariantValues {
  return { key: ulid(), values, price: "", compare: "", unitId, sku: "", barcode: "", trackStock: true, lowStock: "", active: true, weight: null, breaks: [] };
}

/** The form's values from a product as the phone has it. */
function fromProduct(product: SaleProduct): Values {
  return {
    shopId: product.shop_id,
    name: product.name,
    categoryId: product.category?.id ?? "",
    description: product.description ?? "",
    collectOnly: product.collect_only,
    sectionIds: product.section_ids ?? [],
    attrs: (product.attributes ?? []).map((a) => ({ id: a.attribute_id, optionId: a.option_id ?? "", number: a.number ?? "", text: a.text ?? "" })),
    options: (product.options ?? []).map((o) => ({ name: o.name, values: [...o.values] })),
    variants: product.variants.map((v: SaleVariant) => ({
      key: v.id,
      id: v.id,
      values: v.option_values ?? [],
      price: String(v.price),
      compare: v.compare_at_price ? String(v.compare_at_price) : "",
      unitId: v.unit_id,
      sku: v.sku ?? "",
      barcode: v.barcode ?? "",
      trackStock: v.track_stock,
      lowStock: v.low_stock_at !== null ? String(Number(v.low_stock_at)) : "",
      active: v.is_active ?? true,
      weight: v.weight_grams ?? null,
      breaks: v.price_breaks.map((b) => ({ min: String(Number(b.min_quantity)), price: String(b.unit_price) })),
    })),
  };
}

/** The product as it will be once Kheengz takes the save: shown on the phone at once, replaced by Kheengz's copy. */
function previewOf(id: string, draft: ProductDraft, existing: SaleProduct | null, kit: CatalogueKit, shop: CatalogueKit["shops"][number], categoryName: string): SaleProduct {
  return {
    id,
    shop_id: shop.id,
    shop_name: shop.name,
    name: draft.name,
    status: existing?.status ?? "Draft",
    category: { id: draft.category_id, name: categoryName },
    description: draft.description,
    collect_only: draft.collect_only,
    blocked_reason: existing?.blocked_reason ?? null,
    published_at: existing?.published_at ?? null,
    section_ids: draft.section_ids,
    attributes: draft.attributes,
    options: draft.options,
    photo_url: existing?.photo_url ?? null,
    photos: existing?.photos ?? [],
    locations: existing?.locations ?? shop.locations,
    updated_at: new Date().toISOString(),
    local: existing ? existing.local : true,
    variants: draft.variants.map((v, i) => {
      const old = existing?.variants.find((x) => x.id === v.id);
      const unit = kit.units.find((u) => u.id === v.unit_id);
      const counted = v.track_stock ? (x: string | null | undefined) => x ?? "0" : () => null;
      return {
        id: v.id ?? `local-${id}-${i}`,
        label: v.option_values.join(" / "),
        price: v.price,
        price_breaks: v.price_breaks,
        unit: { name: unit?.name ?? "piece", plural: unit?.plural ?? "pieces", allows_decimals: unit?.allows_decimals ?? false },
        track_stock: v.track_stock,
        free: counted(old?.free),
        on_hand: counted(old?.on_hand),
        low_stock_at: v.low_stock_at,
        levels: old?.levels ?? [],
        option_values: v.option_values,
        sku: v.sku,
        barcode: v.barcode,
        unit_id: v.unit_id,
        compare_at_price: v.compare_at_price,
        weight_grams: v.weight_grams,
        is_active: v.is_active,
      };
    }),
  };
}

/** One option: its name and its values as chips (type one, Add). */
function OptionEditor({ control, index, onChange, onRemove }: { control: Control<Values>; index: number; onChange: () => void; onRemove: () => void }) {
  const p = usePalette();
  const [typed, setTyped] = useState("");
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <View style={styles.row}>
        <Text style={{ color: p.text, fontWeight: "800", flex: 1 }}>{`Option ${index + 1}`}</Text>
        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove option ${index + 1}`}>
          <Icon name="trash" size={20} color={p.danger} />
        </Pressable>
      </View>
      <FormTextField control={control} name={`options.${index}.name`} label="Option name" placeholder="Enter the option name" hint="Such as size or colour." />
      <Controller
        control={control}
        name={`options.${index}.values`}
        render={({ field, fieldState }) => {
          const add = () => {
            const value = typed.trim();
            if (!value || field.value.some((v) => v.toLowerCase() === value.toLowerCase())) return setTyped("");
            field.onChange([...field.value, value]);
            setTyped("");
            onChange();
          };
          return (
            <Field label="Values" error={fieldState.error?.message}>
              {field.value.length > 0 && (
                <View style={styles.chips}>
                  {field.value.map((v) => (
                    <Pressable
                      key={v}
                      onPress={() => {
                        field.onChange(field.value.filter((x) => x !== v));
                        onChange();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${v}`}
                      style={[styles.chip, styles.valueChip, { backgroundColor: p.brandSoft, borderColor: p.brand }]}
                    >
                      <Text style={{ color: p.brandText, fontWeight: "700" }}>{v}</Text>
                      <Icon name="x" size={14} color={p.brandText} />
                    </Pressable>
                  ))}
                </View>
              )}
              <View style={styles.row}>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  onSubmitEditing={add}
                  placeholder="Enter a value"
                  placeholderTextColor={p.muted}
                  returnKeyType="done"
                  blurOnSubmit={false}
                  style={[styles.input, { color: p.text, borderColor: fieldState.error ? p.danger : p.border, backgroundColor: p.background }]}
                  accessibilityLabel="Value to add"
                />
                <Button compact label="Add" onPress={add} />
              </View>
            </Field>
          );
        }}
      />
    </View>
  );
}

/** One combination's price, unit, stock and codes, with its bulk prices. */
function VariantEditor({ control, index, kit, title }: { control: Control<Values>; index: number; kit: CatalogueKit; title: string | null }) {
  const p = usePalette();
  const breaks = useFieldArray({ control, name: `variants.${index}.breaks` });
  const track = useWatch({ control, name: `variants.${index}.trackStock` });
  const unitId = useWatch({ control, name: `variants.${index}.unitId` });
  const unit = kit.units.find((u) => u.id === unitId);
  const [more, setMore] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      {title && <Text style={{ color: p.text, fontWeight: "800", fontSize: 16 }}>{title}</Text>}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <FormTextField control={control} name={`variants.${index}.price`} label={`Price (UGX) per ${unit?.name ?? "unit"}`} keyboardType="number-pad" transform={(t) => t.replace(/[^0-9]/g, "")} placeholder="Enter the price" />
        </View>
        <View style={{ flex: 1 }}>
          <FormTextField control={control} name={`variants.${index}.compare`} label="Was (optional)" keyboardType="number-pad" transform={(t) => t.replace(/[^0-9]/g, "")} placeholder="Enter the old price" />
        </View>
      </View>
      <Controller
        control={control}
        name={`variants.${index}.unitId`}
        render={({ field, fieldState }) => (
          <Field label="Sold by the" error={fieldState.error?.message}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {kit.units.map((u) => (
                <Chip key={u.id} label={u.name} on={field.value === u.id} wrong={!!fieldState.error} onPress={() => field.onChange(u.id)} />
              ))}
            </ScrollView>
          </Field>
        )}
      />
      <Controller control={control} name={`variants.${index}.trackStock`} render={({ field }) => <Toggle label="Track stock" hint="Kheengz counts it and stops selling at none." value={field.value} onChange={field.onChange} />} />
      {track && <FormTextField control={control} name={`variants.${index}.lowStock`} label="Reorder level (optional)" keyboardType="decimal-pad" transform={(t) => t.replace(/[^0-9.]/g, "")} placeholder="Enter the reorder level" hint="Shown as Low stock at or below this many." />}

      <Pressable onPress={() => setMore(!more)} accessibilityRole="button" style={styles.row}>
        <Text style={{ color: p.brandText, fontWeight: "700" }}>{more ? "Fewer settings" : "Bulk prices, SKU, barcode"}</Text>
        <Icon name={more ? "up" : "down"} size={16} color={p.brandText} />
      </Pressable>
      {more && (
        <>
          <Text style={{ color: p.muted, fontSize: 13 }}>{`Bulk prices: a lower price per ${unit?.name ?? "unit"} from a quantity (wholesale).`}</Text>
          {breaks.fields.map((b, j) => (
            <View key={b.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <FormTextField control={control} name={`variants.${index}.breaks.${j}.min`} label={`From (${unit?.plural ?? "units"})`} keyboardType="decimal-pad" transform={(t) => t.replace(/[^0-9.]/g, "")} placeholder="Enter the quantity" />
              </View>
              <View style={{ flex: 1 }}>
                <FormTextField control={control} name={`variants.${index}.breaks.${j}.price`} label="Price each (UGX)" keyboardType="number-pad" transform={(t) => t.replace(/[^0-9]/g, "")} placeholder="Enter the price" />
              </View>
              <Pressable onPress={() => breaks.remove(j)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove this bulk price" style={{ paddingTop: 24 }}>
                <Icon name="trash" size={20} color={p.danger} />
              </Pressable>
            </View>
          ))}
          {breaks.fields.length < MAX_BREAKS && <Button compact variant="secondary" icon="plus" label="Add a bulk price" onPress={() => breaks.append({ min: "", price: "" })} />}
          <FormTextField control={control} name={`variants.${index}.sku`} label="SKU (optional)" autoCapitalize="characters" placeholder="Enter your own code" />
          <FormTextField control={control} name={`variants.${index}.barcode`} label="Barcode (optional)" autoCapitalize="characters" keyboardType="default" placeholder="Enter the barcode" />
          <Controller control={control} name={`variants.${index}.active`} render={({ field }) => <Toggle label="Offered" hint="Turn off to stop selling just this one." value={field.value} onChange={field.onChange} />} />
        </>
      )}
    </View>
  );
}

type Category = CatalogueKit["categories"][number];
type PickerRow = { kind: "head"; key: string; title: string } | { kind: "category"; key: string; category: Category };

/**
 * The category, chosen one level at a time as on Shopify (D52): at the top the shop's own trades first ("For your
 * shop", from its type), the rest under "Other categories"; a category with more inside opens, one with nothing inside
 * is chosen. Searching looks through every category by name. A category that is missing can be asked for (online),
 * and the product goes in the nearest one meanwhile.
 */
function CategoryPicker({ kit, shop, current, onPick, onClose }: { kit: CatalogueKit; shop: CatalogueKit["shops"][number] | null; current: string; onPick: (id: string) => void; onClose: () => void }) {
  const p = usePalette();
  const byId = useMemo(() => new Map(kit.categories.map((c) => [c.id, c])), [kit]);
  const childrenOf = useMemo(() => {
    const map = new Map<string | null, Category[]>();
    kit.categories.forEach((c) => map.set(c.parent_id, [...(map.get(c.parent_id) ?? []), c]));
    map.forEach((list) => list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
    return map;
  }, [kit]);
  const [at, setAt] = useState<string | null>(current ? (byId.get(current)?.parent_id ?? null) : null);
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);
  const q = search.trim().toLowerCase();
  const trail: Category[] = [];
  for (let id = at; id && trail.length < 10; id = byId.get(id)?.parent_id ?? null) {
    const c = byId.get(id);
    if (c) trail.unshift(c);
  }

  const back = () => {
    if (asking) setAsking(false);
    else if (q) setSearch("");
    else if (at) setAt(byId.get(at)?.parent_id ?? null);
    else onClose();
  };
  const open = (c: Category) => {
    if ((childrenOf.get(c.id) ?? []).length > 0) {
      setAt(c.id);
      setSearch("");
    } else onPick(c.id);
  };

  const rows: PickerRow[] = (() => {
    const asRows = (list: Category[]) => list.map((c): PickerRow => ({ kind: "category", key: c.id, category: c }));
    if (q) return asRows(kit.categories.filter((c) => c.name.toLowerCase().includes(q) || c.path.toLowerCase().includes(q)));
    const here = childrenOf.get(at) ?? [];
    const mine = at === null ? (shop?.category_ids ?? []) : [];
    if (mine.length === 0) return asRows(here);
    return [
      { kind: "head", key: "mine", title: "For your shop" },
      ...asRows(mine.map((id) => byId.get(id)).filter((c): c is Category => !!c)),
      { kind: "head", key: "other", title: "Other categories" },
      ...asRows(here.filter((c) => !mine.includes(c.id))),
    ];
  })();

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaView style={[styles.screen, { backgroundColor: p.background }]}>
        <View style={[styles.pickerHead, { borderColor: p.border, backgroundColor: p.card }]}>
          {(at || q || asking) && (
            <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
              <Icon name="back" size={24} color={p.text} />
            </Pressable>
          )}
          <Text style={[styles.sheetTitle, { color: p.text }]} numberOfLines={1}>
            {asking ? "Ask for a category" : q ? "Search results" : (trail.at(-1)?.name ?? "Category")}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={24} color={p.muted} />
          </Pressable>
        </View>
        {asking ? (
          <AskCategory shopId={shop?.id ?? kit.shops[0]?.id ?? ""} parent={trail.at(-1) ?? null} />
        ) : (
          <>
            <View style={[styles.search, { borderColor: p.border, backgroundColor: p.card }]}>
              <Icon name="search" size={18} color={p.muted} />
              <TextInput value={search} onChangeText={setSearch} placeholder="Search categories" placeholderTextColor={p.muted} style={{ flex: 1, color: p.text, fontSize: 15, paddingVertical: 8 }} accessibilityLabel="Search categories" />
            </View>
            {!q && trail.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.trailBar} contentContainerStyle={styles.trail}>
                <Pressable onPress={() => setAt(null)} accessibilityRole="button" hitSlop={6}>
                  <Text style={{ color: p.brandText, fontWeight: "700" }}>All</Text>
                </Pressable>
                {trail.map((c, i) => (
                  <View key={c.id} style={styles.row}>
                    <Icon name="chevronRight" size={14} color={p.muted} />
                    <Pressable onPress={() => setAt(c.id)} disabled={i === trail.length - 1} accessibilityRole="button" hitSlop={6}>
                      <Text style={{ color: i === trail.length - 1 ? p.text : p.brandText, fontWeight: "700" }}>{c.name}</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
            <FlatList
              data={rows}
              keyExtractor={(r) => r.key}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 12, gap: 8 }}
              ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{`No category is called "${search.trim()}".`}</Text>}
              ListFooterComponent={
                <Pressable onPress={() => setAsking(true)} accessibilityRole="button" style={[styles.row, { paddingVertical: 14 }]}>
                  <Icon name="plus" size={18} color={p.brandText} />
                  <Text style={{ color: p.brandText, fontWeight: "700" }}>Not here? Ask Kheengz to add it</Text>
                </Pressable>
              }
              renderItem={({ item }) => {
                if (item.kind === "head") return <Text style={[styles.section, { color: p.muted }]}>{item.title.toUpperCase()}</Text>;
                const c = item.category;
                const on = c.id === current;
                const inside = (childrenOf.get(c.id) ?? []).length;
                return (
                  <Pressable
                    onPress={() => open(c)}
                    accessibilityRole="button"
                    accessibilityLabel={inside ? `${c.name}, ${inside} inside` : c.name}
                    style={[styles.categoryRow, { backgroundColor: on ? p.brandSoft : p.card, borderColor: on ? p.brand : p.border }]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }}>{c.name}</Text>
                      {q && c.path !== c.name ? <Text style={{ color: p.muted, fontSize: 12 }}>{c.path}</Text> : null}
                    </View>
                    {on ? <Icon name="check" size={20} color={p.brand} /> : inside ? <Icon name="chevronRight" size={20} color={p.muted} /> : null}
                  </Pressable>
                );
              }}
            />
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

/** Ask Kheengz for a category that is missing, under the one being looked at (online; the answer comes as a notification). */
function AskCategory({ shopId, parent }: { shopId: string; parent: Category | null }) {
  const p = usePalette();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (name.trim().length < 2) return setError("Enter the category name.");
    setBusy(true);
    setError(null);
    try {
      const answer = await api<{ message: string }>("POST", `shops/${shopId}/category-requests`, { body: { name: name.trim(), parent_id: parent?.id ?? null } });
      setSent(answer.message);
    } catch (e) {
      setError(e instanceof ApiError ? (e.offline ? "No internet. Connect, then send it again." : (e.field("name") ?? e.message)) : "It could not be sent. Try again.");
    } finally {
      setBusy(false);
    }
  };
  if (sent) {
    return (
      <View style={styles.body}>
        <Notice tone="success">{sent}</Notice>
      </View>
    );
  }
  return (
    <View style={styles.body}>
      <Text style={{ color: p.muted }}>{parent ? `It will go under ${parent.path}.` : "It will be a new top category."}</Text>
      <Field label="Category name" error={error ?? undefined}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Enter the category name"
          placeholderTextColor={p.muted}
          autoFocus
          autoCapitalize="sentences"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
          style={[styles.input, { flex: 0, color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.card }]}
          accessibilityLabel="Category name"
        />
      </Field>
      <Button label="Send to Kheengz" busy={busy} busyLabel="Sending..." onPress={() => void send()} />
    </View>
  );
}

/** A new section for the shop, made from the product form (online) and ticked on the product at once. */
function NewSection({ shopId, onMade }: { shopId: string; onMade: (id: string) => void }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[styles.chip, styles.valueChip, { borderColor: p.brand, borderStyle: "dashed", backgroundColor: p.card }]}>
        <Icon name="plus" size={16} color={p.brandText} />
        <Text style={{ color: p.brandText, fontWeight: "700" }}>New section</Text>
      </Pressable>
    );
  }
  const add = async () => {
    if (name.trim().length < 2) return setError("Enter the section name.");
    setBusy(true);
    setError(null);
    try {
      const made = await api<{ data: { id: string } }>("POST", `shops/${shopId}/sections`, { body: { name: name.trim() } });
      await refreshKit(true);
      onMade(made.data.id);
      setName("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiError ? (e.offline ? "No internet. A new section needs a connection; the product can be saved without it." : (e.field("name") ?? e.message)) : "It could not be added. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6, width: "100%" }}>
      <View style={styles.row}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Enter the section name"
          placeholderTextColor={p.muted}
          autoFocus
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={() => void add()}
          style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.card }]}
          accessibilityLabel="New section name"
        />
        <Button compact label="Add" busy={busy} onPress={() => void add()} />
      </View>
      {error ? <Text style={{ color: p.danger, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: p.text, fontSize: 14, fontWeight: "600" }}>{label}</Text>
      {hint ? <Text style={{ color: p.muted, fontSize: 13 }}>{hint}</Text> : null}
      {children}
      {error ? (
        <View style={styles.row}>
          <Icon name="alert" size={14} color={p.danger} />
          <Text style={{ color: p.danger, fontSize: 13, flex: 1 }}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  const p = usePalette();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: p.text, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: p.brand, false: p.border }} thumbColor="#fff" accessibilityLabel={label} />
    </View>
  );
}

function Chip({ label, on, onPress, wrong }: { label: string; on: boolean; onPress: () => void; wrong?: boolean }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: wrong ? p.danger : on ? p.brand : p.border }]}>
      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  body: { padding: 12, gap: 14, paddingBottom: 32 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  valueChip: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  select: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  pickerHead: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1 },
  sheetTitle: { fontSize: 19, fontWeight: "800", flex: 1 },
  search: { margin: 12, marginBottom: 0, minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  categoryRow: { borderWidth: 1, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  // A horizontal bar never stretches or shrinks in the column: its own height, the whole trail readable.
  trailBar: { flexGrow: 0, flexShrink: 0, minHeight: 40 },
  trail: { paddingHorizontal: 12, paddingVertical: 10, gap: 6, alignItems: "center" },
});
