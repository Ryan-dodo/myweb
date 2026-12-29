export async function verifySession(signal) {
  const response = await fetch("/api/session", {cache:"no-store", signal});
  if (!response.ok) throw Error("暂时无法校验身份");
  const {user} = await response.json();
  if (signal?.aborted) return null;
  if (user) localStorage.setItem("userInfo", JSON.stringify(user));
  else localStorage.removeItem("userInfo");
  return user;
}

export const loginTarget = () => {
  const next = new URLSearchParams(location.search).get("next");
  return ["ai","files","ourpage","setting","board","farm"].includes(next) ? "/"+next : "/logined";
};
