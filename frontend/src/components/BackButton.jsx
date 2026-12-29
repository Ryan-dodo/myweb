import { Link } from "react-router-dom";
import "./backButton.css";

export default function BackButton({ to = "/guide", onBack, label = "返回导航", corner = false }) {
  const props = {
    className: corner ? "site-back site-back-corner" : "site-back",
    "aria-label": label,
    title: label,
    children: <span aria-hidden="true">&lt;</span>,
  };
  return onBack
    ? <button type="button" onClick={onBack} {...props} />
    : <Link to={to} {...props} />;
}
