import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/**
 * Password input with an accessible show/hide toggle button.
 */
export function PasswordInput({
  className = "",
  style,
  wrapperStyle,
  disabled,
  ...props
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div
      className="password-input-wrap"
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        width: "100%",
        ...wrapperStyle,
      }}
    >
      <input
        {...props}
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={className}
        style={{
          width: "100%",
          paddingRight: "2.6rem",
          ...style,
        }}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
        style={{
          position: "absolute",
          right: "0.35rem",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "2rem",
          height: "2rem",
          border: 0,
          background: "transparent",
          color: "inherit",
          opacity: 0.7,
          cursor: disabled ? "not-allowed" : "pointer",
          borderRadius: "0.4rem",
        }}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

export default PasswordInput;
