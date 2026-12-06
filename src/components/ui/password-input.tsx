"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { IconButton } from "@/components/ui/icon-button";

/** A password field with a show/hide toggle. On a phone there's no other way
 *  to check what went into a masked field, so every password entry offers the
 *  reveal. Leads with the lock glyph like the rest of the password fields. */
function PasswordInput({
  icon = "lock",
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "action">) {
  const [visible, setVisible] = React.useState(false);
  return (
    <Input
      icon={icon}
      type={visible ? "text" : "password"}
      // Once revealed it's a text field: keep mobile keyboards from
      // capitalising or "correcting" the password.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      {...props}
      action={
        <IconButton
          icon={visible ? "eye-off" : "eye"}
          label={visible ? "Hide password" : "Show password"}
          size="icon-sm"
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          disabled={props.disabled}
        />
      }
    />
  );
}

export { PasswordInput };
