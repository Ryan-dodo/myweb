import { Link } from "react-router-dom";
import "./backButton.css";

export default function BackButton({ to = "/guide", onBack, label = "返回导航", corner = false }) {
  const props = {
    className: corner ? "site-back site-back-corner" : "site-back",
    "aria-label": label,
    title: label,
    children: (
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M15.5 4.5 8 12l7.5 7.5" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  };
  return onBack
    ? <button type="button" onClick={onBack} {...props} />
    : <Link to={to} {...props} />;
}
