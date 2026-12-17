document.addEventListener('DOMContentLoaded', () => {
    // 1. Unified search (name, member, location, date) with filter icon scope & autocomplete suggestions
    const searchInput = document.getElementById('searchInput');
    const suggestBox = document.getElementById('suggestBox');
    const filterBtn = document.getElementById('filterBtn');
    const filterMenu = document.getElementById('filterMenu');
    const filterOptions = filterMenu ? Array.from(filterMenu.querySelectorAll('.filter-option')) : [];
    const sections = Array.from(document.querySelectorAll('.catalog-section'));
    const noMatchEl = document.getElementById('noMatchState');

    if (searchInput) {
        const cards = Array.from(document.querySelectorAll('.artist-card'));

        let activeScope = 'all';
        const scopeMeta = {
            all: { placeholder: 'Search name, member, location, date...', title: 'Search filter: All' },
            name: { placeholder: 'Search band or artiste name...', title: 'Search filter: Name' },
            member: { placeholder: 'Search band member...', title: 'Search filter: Member' },
            location: { placeholder: 'Search concert location...', title: 'Search filter: Location' },
            date: { placeholder: 'Search year, album, or tour date...', title: 'Search filter: Date' }
        };

        const getHaystack = (card, scope) => {
            const name = card.getAttribute('data-name') || '';
            const members = card.getAttribute('data-members') || '';
            const places = card.getAttribute('data-places') || '';
            const dates = [
                card.getAttribute('data-created') || '',
                card.getAttribute('data-album') || '',
                card.getAttribute('data-dates') || ''
            ].join(' ');

            switch (scope) {
                case 'name': return name.toLowerCase();
                case 'member': return members.toLowerCase();
                case 'location': return places.toLowerCase();
                case 'date': return dates.toLowerCase();
                default: return [name, members, places, dates].join(' ').toLowerCase();
            }
        };

        const applyFilters = () => {
            const q = searchInput.value.trim().toLowerCase();
            let shown = 0;

            sections.forEach((sec) => {
                const secCards = Array.from(sec.querySelectorAll('.artist-card'));
                let secShown = 0;
                secCards.forEach((card) => {
                    const ok = !q || getHaystack(card, activeScope).includes(q);
                    card.style.display = ok ? 'flex' : 'none';
                    if (ok) secShown++;
                });
                const countEl = sec.querySelector('[data-section-count]');
                if (countEl) countEl.textContent = String(secShown);
                sec.style.display = secShown > 0 ? '' : 'none';
                shown += secShown;
            });

            if (cards.length && noMatchEl) {
                noMatchEl.style.display = shown === 0 ? 'block' : 'none';
            }
        };

        // Autocomplete suggestions powered by /api/search?q=...&by=...
        let fetchCtrl = null;
        let suggestTimer = null;
        let activeIdx = -1;

        const closeSuggest = () => {
            if (!suggestBox) return;
            suggestBox.classList.remove('open');
            suggestBox.innerHTML = '';
            activeIdx = -1;
        };

        const closeFilterMenu = () => {
            if (!filterMenu || !filterBtn) return;
            filterMenu.classList.remove('open');
            filterBtn.setAttribute('aria-expanded', 'false');
        };

        const setScope = (scope) => {
            activeScope = scopeMeta[scope] ? scope : 'all';
            const meta = scopeMeta[activeScope];
            searchInput.placeholder = meta.placeholder;
            if (filterBtn) {
                filterBtn.classList.toggle('has-filter', activeScope !== 'all');
                filterBtn.title = meta.title;
            }
            filterOptions.forEach((btn) => {
                const selected = btn.getAttribute('data-scope') === activeScope;
                btn.classList.toggle('active', selected);
                btn.setAttribute('aria-checked', selected ? 'true' : 'false');
            });
            closeFilterMenu();
            applyFilters();
            if (searchInput.value.trim()) {
                fetchSuggestions(searchInput.value);
            }
            searchInput.focus();
        };

        const renderSuggestions = (hits) => {
            if (!suggestBox) return;
            if (!Array.isArray(hits) || !hits.length) {
                closeSuggest();
                return;
            }
            suggestBox.innerHTML = '';
            activeIdx = -1;
            hits.forEach((hit) => {
                const a = document.createElement('a');
                a.className = 'suggest-item';
                a.href = '/artist?id=' + encodeURIComponent(hit.id);
                a.setAttribute('role', 'option');

                const nm = document.createElement('span');
                nm.className = 'suggest-name';
                nm.textContent = hit.name;

                const mt = document.createElement('span');
                mt.className = 'suggest-match';
                mt.textContent = hit.match || 'name';

                a.appendChild(nm);
                a.appendChild(mt);
                suggestBox.appendChild(a);
            });
            suggestBox.classList.add('open');
        };

        const fetchSuggestions = (q) => {
            if (!suggestBox) return;
            const clean = q.trim();
            if (!clean) {
                closeSuggest();
                return;
            }
            if (fetchCtrl) fetchCtrl.abort();
            fetchCtrl = new AbortController();
            const url = '/api/search?q=' + encodeURIComponent(clean) +
                (activeScope !== 'all' ? '&by=' + encodeURIComponent(activeScope) : '');
            fetch(url, { signal: fetchCtrl.signal })
                .then((r) => (r.ok ? r.json() : []))
                .then((hits) => renderSuggestions(hits))
                .catch(() => {});
        };

        searchInput.addEventListener('input', () => {
            closeFilterMenu();
            applyFilters();
            clearTimeout(suggestTimer);
            const val = searchInput.value;
            suggestTimer = setTimeout(() => fetchSuggestions(val), 110);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (!suggestBox || !suggestBox.classList.contains('open')) return;
            const items = Array.from(suggestBox.querySelectorAll('.suggest-item'));
            if (!items.length) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                activeIdx = (activeIdx + 1) % items.length;
                items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                activeIdx = (activeIdx - 1 + items.length) % items.length;
                items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
            } else if (e.key === 'Enter' && activeIdx >= 0 && items[activeIdx]) {
                e.preventDefault();
                window.location.href = items[activeIdx].href;
            } else if (e.key === 'Escape') {
                closeSuggest();
            }
        });

        searchInput.addEventListener('focus', () => {
            closeFilterMenu();
            if (searchInput.value.trim()) fetchSuggestions(searchInput.value);
        });

        filterBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!filterMenu) return;
            const opening = !filterMenu.classList.contains('open');
            closeSuggest();
            filterMenu.classList.toggle('open', opening);
            filterBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        });

        filterOptions.forEach((opt) => {
            opt.addEventListener('click', () => {
                setScope(opt.getAttribute('data-scope') || 'all');
            });
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-wrap')) closeSuggest();
            if (!e.target.closest('.filter-wrap')) closeFilterMenu();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeFilterMenu();
        });
    }

    // 2. Clean raw API location slugs on artist.html (e.g., "new_york-usa" -> "new york, usa")
    const locationCells = document.querySelectorAll('.location-cell');
    locationCells.forEach((cell) => {
        cell.textContent = cell.textContent
            .replace(/_/g, ' ')
            .replace(/-/g, ', ');
    });
});