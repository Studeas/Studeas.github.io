// Shared navigation for standalone blog pages; no framework or external assets.
(() => {
  const main = document.querySelector('main');
  if (!main || document.querySelector('.blog-toc')) return;

  const headings = [...main.querySelectorAll('h1, h2, h3, h4')]
    .filter((heading) => !heading.closest('[data-inline-toc]'));
  if (headings.length < 2) return;

  const chinese = document.documentElement.lang.startsWith('zh');
  const sidebar = document.createElement('aside');
  sidebar.className = 'blog-toc';
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = chinese ? '目录' : 'On this page';
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', chinese ? '文章目录' : 'Table of contents');
  const list = document.createElement('ol');
  nav.append(list);
  details.append(summary, nav);
  sidebar.append(details);

  const links = headings.map((heading, index) => {
    if (!heading.id) {
      let id = `section-${index + 1}`;
      while (document.getElementById(id)) id += '-section';
      heading.id = id;
    }
    heading.tabIndex = -1;
    const item = document.createElement('li');
    item.className = `toc-level-${heading.tagName.slice(1)}`;
    const link = document.createElement('a');
    link.href = `#${encodeURIComponent(heading.id)}`;
    if (heading.tagName === 'H1') {
      link.textContent = chinese ? '概览' : 'Overview';
    } else {
      // Keep inline mathematics in heading labels without duplicating any IDs.
      const label = heading.cloneNode(true);
      label.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
      link.append(...label.childNodes);
    }
    item.append(link);
    list.append(item);
    link.addEventListener('click', () => {
      if (!desktop.matches) details.open = false;
      heading.focus({ preventScroll: true });
    });
    return link;
  });

  main.before(sidebar);
  document.body.classList.add('has-blog-toc');
  const desktop = window.matchMedia('(min-width: 1100px)');
  const syncLayout = () => {
    details.open = desktop.matches;
    summary.tabIndex = desktop.matches ? -1 : 0;
    scheduleUpdate();
  };
  summary.addEventListener('click', (event) => {
    if (desktop.matches) event.preventDefault();
  });
  sidebar.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !desktop.matches && details.open) {
      details.open = false;
      summary.focus();
    }
  });

  let activeIndex = -1;
  let scheduled = false;
  function updateActiveHeading() {
    scheduled = false;
    const threshold = desktop.matches ? 96 : summary.getBoundingClientRect().bottom + 64;
    let current = 0;
    headings.forEach((heading, index) => {
      if (heading.getBoundingClientRect().top <= threshold) current = index;
    });
    if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      current = headings.length - 1;
    }
    if (current === activeIndex) return;
    if (activeIndex >= 0) links[activeIndex].removeAttribute('aria-current');
    activeIndex = current;
    const activeLink = links[current];
    activeLink.setAttribute('aria-current', 'location');

    // Keep the current section visible without moving the article or interrupting
    // someone browsing the directory with their pointer or keyboard.
    if (desktop.matches && !sidebar.matches(':hover') && !sidebar.contains(document.activeElement)) {
      const viewport = nav.getBoundingClientRect();
      const entry = activeLink.getBoundingClientRect();
      if (entry.top < viewport.top) nav.scrollTop += entry.top - viewport.top - 8;
      else if (entry.bottom > viewport.bottom) nav.scrollTop += entry.bottom - viewport.bottom + 8;
    }
  }
  function scheduleUpdate() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(updateActiveHeading);
    }
  }

  syncLayout();
  desktop.addEventListener('change', syncLayout);
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('hashchange', scheduleUpdate);
  document.addEventListener('load', scheduleUpdate, true);
  document.fonts.ready.then(scheduleUpdate);
})();
