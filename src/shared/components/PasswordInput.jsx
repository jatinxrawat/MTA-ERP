import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/**
 * Password input with an accessible 44px show/hide toggle button.
 */
export function PasswordInput({
  ref,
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
        ref={ref}
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={className}
        style={{
          width: "100%",
          minHeight: "44px",
          paddingRight: "3rem",
          ...style,
        }}
      />
      <button
        type="button"
        className="password-toggle-btn"
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
        style={{
          position: "absolute",
          right: "0.15rem",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minWidth: "44px",
          minHeight: "44px",
          border: 0,
          background: "transparent",
          color: "var(--muted)",
          cursor: disabled ? "not-allowed" : "pointer",
          borderRadius: "0.5rem",
        }}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export default PasswordInput;
