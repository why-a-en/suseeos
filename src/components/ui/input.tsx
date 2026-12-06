"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Icon, type IconName } from "@/components/icon";
import { useFieldControlId, useFieldRequired } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { fieldShellWrapper, fieldShellInner } from "@/components/ui/field-shell";

/** Single-line text input, with optional leading icon and trailing unit.
 *
 *  That icon/suffix arrangement is exactly what the registry's InputGroup is
 *  for, so it's built on that rather than a hand-rolled flex wrapper: the
 *  addons get `cursor-text` and click-through to the control, and the group
 *  keeps focus and invalid state on the element that owns the corners (the
 *  bare `<input>` has no radius of its own, so a ring drawn on it would poke
 *  out of the rounded field).
 *
 *  InputGroup's own palette and 9px height are replaced by this system's
 *  field shell — see field-shell.ts, which is also what Textarea and
 *  SearchField render, so all three are one treatment. */
function Input({
  icon,
  suffix,
  action,
  invalid,
  disabled,
  className,
  id,
  required,
  ...props
}: React.ComponentProps<"input"> & {
  icon?: IconName;
  suffix?: string;
  /** A trailing control, e.g. PasswordInput's reveal toggle. Same
   *  arrangement as SearchField's clear button. */
  action?: React.ReactNode;
  invalid?: boolean;
}) {
  const controlId = useFieldControlId(id);
  const isRequired = useFieldRequired(required);
  return (
    <InputGroup
      data-disabled={disabled || undefined}
      className={cn(fieldShellWrapper, "h-(--control-h-md) rounded-sm shadow-none", className)}
    >
      {icon ? (
        <InputGroupAddon align="inline-start" className="pl-3 text-text-faint">
          <Icon name={icon} size={16} />
        </InputGroupAddon>
      ) : null}
      <InputGroupInput
        id={controlId}
        disabled={disabled}
        required={isRequired}
        aria-invalid={invalid || undefined}
        className={cn(fieldShellInner, icon ? "pl-0" : "pl-3", action ? "pr-0" : "pr-3")}
        {...props}
      />
      {suffix ? (
        <InputGroupAddon align="inline-end" className="pr-3 font-ui text-small text-text-faint">
          {suffix}
        </InputGroupAddon>
      ) : null}
      {action ? (
        // `mr-0!` cancels the registry addon's negative nudge for a button,
        // which otherwise pushes it past the field edge — see search-field.tsx.
        <InputGroupAddon align="inline-end" className="mr-0! pr-1">
          {action}
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

export { Input };
