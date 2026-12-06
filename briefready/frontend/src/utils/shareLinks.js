export const whatsappLink = (text) =>
  `https://wa.me/?text=${encodeURIComponent(text)}`;
export const mailtoLink = (subject, body) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
