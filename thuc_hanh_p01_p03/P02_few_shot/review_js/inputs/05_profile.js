export function renderComment(comment) {
  const box = document.querySelector("#comments");
  box.innerHTML += `<p>${comment.text}</p>`;
}

export function topScores(scores) {
  return scores.sort().slice(-3);
}

export async function saveProfile(user) {
  console.log("save profile", user.email, user.password);
  const res = await fetch("/api/profile", { method: "POST", body: JSON.stringify(user) });
  return res.json();
}

export function getLabel(user) {
  return user.active ? (user.admin ? "Quản trị" : user.vip ? "VIP" : "Thường") : user.banned ? "Bị khoá" : "Chưa kích hoạt";
}
