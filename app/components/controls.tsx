import { useEffect, useRef, type ElementType, type ReactNode } from "react";

type FieldTag = "s-text-field" | "s-number-field" | "s-color-field" | "s-checkbox" | "s-select";

/** Any other attribute is passed straight to the Polaris element (label, details, min, …). */
type Attributes = { [attribute: string]: unknown };

/** Text, number, colour and select fields: the value comes back as the element's string value. */
type FieldProps = Attributes & {
  value?: string | number | null;
  onValue: (value: string) => void;
  children?: ReactNode;
};

type CheckProps = Attributes & {
  checked?: boolean;
  onValue: (checked: boolean) => void;
};

type FieldElement = HTMLElement & { value?: string; checked?: boolean };

type CtlProps = Attributes & {
  as: FieldTag;
  value?: string | number | null;
  checked?: boolean;
  onValue: ((value: string) => void) | ((checked: boolean) => void);
  children?: ReactNode;
};

// Polaris web components dispatch native "input"/"change" events and expect
// value/checked to be set as properties, so bridge them to React state here.
function Ctl({ as, value, checked, onValue, children, ...rest }: CtlProps) {
  const ref = useRef<FieldElement>(null);
  const isCheck = as === "s-checkbox";
  // The tag is one of a fixed set of Polaris elements; their own prop types differ per tag
  const Tag = as as unknown as ElementType;
  // The latest callback, so the listeners are attached once instead of on every render
  const onValueRef = useRef(onValue);
  onValueRef.current = onValue;
  // The value last reported or set from React, so one edit is reported once
  const last = useRef<string | boolean | undefined>(undefined);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    // Fields fire both "input" and "change" for one edit; report each new value once
    const handler = () => {
      const next = isCheck ? !!node.checked : (node.value ?? "");
      if (next === last.current) return;
      last.current = next;
      if (isCheck) (onValueRef.current as (checked: boolean) => void)(next as boolean);
      else (onValueRef.current as (value: string) => void)(next as string);
    };
    node.addEventListener("input", handler);
    node.addEventListener("change", handler);
    return () => {
      node.removeEventListener("input", handler);
      node.removeEventListener("change", handler);
    };
  }, [isCheck]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (isCheck) {
      if (node.checked !== !!checked) node.checked = !!checked;
      last.current = !!checked;
    } else {
      if (node.value !== String(value ?? "")) node.value = String(value ?? "");
      last.current = String(value ?? "");
    }
  });

  return (
    <Tag ref={ref} {...rest}>
      {children}
    </Tag>
  );
}

export const Text = (p: FieldProps) => <Ctl as="s-text-field" {...p} />;
export const Num = (p: FieldProps) => <Ctl as="s-number-field" {...p} />;
export const Color = (p: FieldProps) => <Ctl as="s-color-field" {...p} />;
export const Check = (p: CheckProps) => <Ctl as="s-checkbox" {...p} />;

/** The page's primary Save button: disabled with nothing to save, spinning while saving. */
export const SaveButton = ({
  saving,
  dirty,
  onSave,
}: {
  saving: boolean;
  dirty: boolean;
  onSave: () => void;
}) => (
  <s-button
    slot="primary-action"
    variant="primary"
    onClick={onSave}
    {...(saving ? { loading: true } : {})}
    {...(!dirty ? { disabled: true } : {})}
  >
    Save
  </s-button>
);

/** [value, label] pairs */
export type SelectOptions = readonly (readonly [string | number, string])[];

export const Select = ({
  options,
  ...p
}: FieldProps & { options: SelectOptions }) => (
  <Ctl as="s-select" {...p}>
    {options.map(([v, l]) => (
      <s-option key={v} value={String(v)}>
        {l}
      </s-option>
    ))}
  </Ctl>
);
