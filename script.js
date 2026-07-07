// ===== Mobile menu toggle =====
const burger = document.getElementById('burger');
const navLinks = document.querySelector('.nav-links');

burger.addEventListener('click', () => {
  navLinks.classList.toggle('active');
  burger.classList.toggle('active');
});

navLinks.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    navLinks.classList.remove('active');
  });
});

// ===== Reveal on scroll =====
const revealElements = document.querySelectorAll(
  '.section-title, .about-content, .skill-card, .project-card, .timeline-item, .extra-card, .contact-content'
);

revealElements.forEach((el) => el.classList.add('reveal'));

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.15 }
);

revealElements.forEach((el) => observer.observe(el));

// ===== Footer year =====
document.getElementById('year').textContent = new Date().getFullYear();

// ===== Contact form (FormSubmit — les messages arrivent par email) =====
const form = document.getElementById('contact-form');
const formNote = document.getElementById('form-note');
const submitBtn = document.getElementById('contact-submit');
const FORM_ENDPOINT = 'https://formsubmit.co/ajax/m.adeola.lassissi@gmail.com';

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const data = Object.fromEntries(new FormData(form));
  // Le piège anti-spam : si ce champ caché est rempli, c'est un robot.
  if (data._honey) return;

  submitBtn.disabled = true;
  submitBtn.textContent = 'Envoi en cours...';
  formNote.textContent = '';

  try {
    const resp = await fetch(FORM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name: data.name,
        email: data.email,
        message: data.message,
        _subject: `Portfolio — nouveau message de ${data.name}`,
        _template: 'table',
      }),
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);

    formNote.textContent = 'Merci pour votre message ! Je vous répondrai au plus vite.';
    form.reset();
  } catch (err) {
    formNote.textContent =
      "L'envoi a échoué — écrivez-moi directement à m.adeola.lassissi@gmail.com";
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Envoyer';
  }
});
