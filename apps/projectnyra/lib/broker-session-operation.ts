import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

// Panel-local observation and operation ownership only. No tokens, remote
// cancellation, server authorization or session revocation are inferred.
function observedUser(session: Session | null): string | null {
  const id = session?.user?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

type Operation = { id: symbol; issued: boolean; superseded: boolean };
type Observation = {
  signedIn: boolean;
  clearPassword: boolean;
  clearEmail: boolean;
  notice?: string;
  busy: boolean;
  blocked: boolean;
};

export class BrokerSessionOperations {
  private active = false;
  private operation: Operation | null = null;
  private observed = false;
  private userId: string | null = null;

  mount() { this.active = true; }

  unmount() {
    this.active = false;
    this.operation = null;
    this.observed = false;
    this.userId = null;
  }

  begin(): symbol | null {
    if (!this.active || this.operation) return null;
    const id = Symbol();
    this.operation = { id, issued: false, superseded: false };
    return id;
  }

  current(id: symbol) {
    return this.active && this.operation?.id === id && !this.operation.superseded;
  }

  issue(id: symbol) {
    if (!this.current(id) || !this.operation || this.operation.issued) return false;
    this.operation.issued = true;
    return true;
  }

  result(id: symbol, session: Session | null) {
    if (!this.current(id)) return false;
    const next = observedUser(session);
    if (session && next === null) return false;
    this.observed = true;
    this.userId = next;
    return true;
  }

  finish(id: symbol) {
    if (!this.active || this.operation?.id !== id) return false;
    this.operation = null;
    return true;
  }

  observe(event: AuthChangeEvent, session: Session | null): Observation | null {
    if (!this.active) return null;
    const next = event === "SIGNED_OUT" ? null : observedUser(session);

    // A delayed bootstrap is not a revocation or a newer operation result.
    // Once another event/result is observed, it cannot overwrite that state.
    if (event === "INITIAL_SESSION") {
      if (this.observed) return null;
      this.observed = true;
      this.userId = next;
      // A previously unknown signed-in identity is a meaningful change,
      // even if first reported by bootstrap. Null bootstrap is harmless.
      if (next !== null && this.operation) {
        if (this.operation.issued) this.operation.superseded = true;
        else this.operation = null;
      }
      return {
        signedIn: next !== null, clearPassword: next !== null, clearEmail: false,
        busy: this.operation !== null, blocked: this.operation?.superseded === true,
      };
    }

    // Refresh/user metadata events for the same observed user are routine.
    // A changed or absent identity is not a routine refresh.
    if ((event === "TOKEN_REFRESHED" || event === "USER_UPDATED") &&
        this.observed && next !== null && next === this.userId) return null;

    this.observed = true;
    this.userId = next;
    if (this.operation) {
      if (this.operation.issued) this.operation.superseded = true;
      else this.operation = null; // Safe: no SDK mutation was invoked yet.
    }
    return {
      signedIn: next !== null,
      clearPassword: true,
      clearEmail: next === null,
      notice: event === "SIGNED_OUT" ? "Signed out of this tab." : "",
      busy: this.operation !== null,
      blocked: this.operation?.superseded === true,
    };
  }
}
