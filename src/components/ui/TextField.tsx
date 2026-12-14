import { useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { usePalette } from "@/constants/brand";
import { Icon, type IconName } from "@/components/ui/Icon";

export interface TextFieldProps extends Omit<TextInputProps, "style"> {
  label: string;
  /** Shown under the box in red, with a red border; replaces the hint. */
  error?: string;
  /** A short help line under the box. */
  hint?: string;
  /** An icon inside the box on the left. */
  icon?: IconName;
  /** A password: hidden, with Show / Hide on the right. */
  secret?: boolean;
  /** Something of the field's own on the right (a unit, a button). */
  right?: ReactNode;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/**
 * One labelled box, as every form in the app has it: the label above, the box (brand border while typing, red when
 * wrong), the message under it, and for passwords an eye to show or hide what was typed.
 */
export function TextField({ label, error, hint, icon, secret, right, editable = true, onFocus, onBlur, ref, ...input }: TextFieldProps) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const border = error ? p.danger : focused ? p.brand : p.border;

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: p.text }]}>{label}</Text>
      <View style={[styles.box, { borderColor: border, backgroundColor: editable ? p.card : p.background, borderWidth: focused || error ? 1.5 : 1 }]}>
        {icon && <Icon name={icon} size={18} color={error ? p.danger : p.muted} />}
        <TextInput
          ref={ref}
          {...input}
          editable={editable}
          secureTextEntry={secret && !shown}
          placeholderTextColor={p.muted}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: p.text }]}
        />
        {secret && (
          <Pressable onPress={() => setShown((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={shown ? "Hide the password" : "Show the password"}>
            <Icon name={shown ? "eyeOff" : "eye"} size={20} color={p.muted} />
          </Pressable>
        )}
        {right}
      </View>
      {error ? (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <Icon name="alert" size={14} color={p.danger} />
          <Text style={[styles.messageText, { color: p.danger }]}>{error}</Text>
        </View>
      ) : hint ? (
        <Text style={[styles.messageText, { color: p.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** A TextField bound to a react-hook-form field: its value, its error, and touched on blur. */
export function FormTextField<T extends FieldValues>({
  control,
  name,
  transform,
  ...props
}: Omit<TextFieldProps, "value" | "onChangeText" | "error"> & {
  control: Control<T>;
  name: Path<T>;
  /** Cleans what is typed before it is kept (digits only for a code). */
  transform?: (text: string) => string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          {...props}
          ref={field.ref}
          value={(field.value as string | undefined) ?? ""}
          onChangeText={(text) => field.onChange(transform ? transform(text) : text)}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: "600" },
  box: { minHeight: 50, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  message: { flexDirection: "row", alignItems: "center", gap: 6 },
  messageText: { fontSize: 13, flexShrink: 1 },
});
