import { Component, type ReactNode } from "react";
import { t } from "../i18n/index.js";

interface Props {
  offline: boolean;
  onClose?: () => void;
  /** Inside a panel already: show only the message. */
  inline?: boolean;
  children: ReactNode;
}

/** Shows a short card when the prize screens cannot load, instead of taking the game down with them. */
export class PrizeBoundary extends Component<Props, { broken: boolean }> {
  override state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  override render() {
    if (!this.state.broken && !this.props.offline) return this.props.children;
    if (this.props.inline) return <p className="prize-quiet prize-waiting">{t("rankedDown")}</p>;
    return (
      <section className="panel" role="alertdialog" aria-label={t("prizeTitle")}>
        <h2>{t("prizeTitle")}</h2>
        <p className="prize-quiet">{t(this.props.offline ? "prizeOffline" : "prizeErrFailed")}</p>
        <button type="button" className="primary-btn" onClick={this.props.onClose} autoFocus>
          {t("close")}
        </button>
      </section>
    );
  }
}
