import { ForceCancelPage } from "../../../pages/ForceCancelPage";
import "./force-cancel.css";

/** V2 presentation adapter; the proven cancellation workflow remains the behavior owner. */
export function V2ForceCancelPage() {
  return <div className="v2-force-cancel-route"><ForceCancelPage /></div>;
}

export default V2ForceCancelPage;
