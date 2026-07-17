import type { AuthScreenProps } from "../types";

export default function AuthScreen({
  authTab,
  authForm,
  authError,
  authLoading,
  onTabChange,
  onFormChange,
  onSubmit
}: AuthScreenProps) {
  return (
    <div className="auth-shell">
      <section className="auth-card card">
        <p className="eyebrow">Workspace Incident Tracker</p>
        <p className="lede">
          Sign in or register to manage incidents, members, audit trails, and restore flows in
          one workspace-aware interface.
        </p>

        <div className="tabs">
          <button type="button" className={authTab === "login" ? "tab active" : "tab"} onClick={() => onTabChange("login")}>
            Login
          </button>
          <button type="button" className={authTab === "register" ? "tab active" : "tab"} onClick={() => onTabChange("register")}>
            Register
          </button>
        </div>

        <form className="stack" onSubmit={onSubmit}>
          <input
            className="text-input"
            type="email"
            value={authForm.email}
            onChange={(event) => onFormChange((current) => ({ ...current, email: event.target.value }))}
            placeholder="Email"
          />
          <input
            className="text-input"
            type="password"
            value={authForm.password}
            onChange={(event) => onFormChange((current) => ({ ...current, password: event.target.value }))}
            placeholder="Password"
          />
          <button className="primary-button" disabled={authLoading}>
            {authLoading ? "Working..." : authTab === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        {authError ? <p className="error-text">{authError}</p> : null}
      </section>
    </div>
  );
}
