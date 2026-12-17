// Wait until the HTML page has finished loading before grabbing elements
document.addEventListener('DOMContentLoaded', () => {
    // 1. Unified search (name, member, location, date) with filter icon scope & autocomplete suggestions
    const searchInput = document.getElementById('searchInput');
    const suggestBox = document.getElementById('suggestBox');
    const filterBtn = document.getElementById('filterBtn');
    const filterMenu = document.getElementById('filterMenu');
    // Convert NodeLists to real Arrays so we can easily use .forEach() and other array methods
    const filterOptions = filterMenu ? Array.from(filterMenu.querySelectorAll('.filter-option')) : [];
    const sections = Array.from(document.querySelectorAll('.catalog-section'));
    const noMatchEl = document.getElementById('noMatchState');

    // Only run the search logic on pages that actually have a search box (like index.html)
    if (searchInput) {
        const cards = Array.from(document.querySelectorAll('.artist-card'));

        // Tracks which field we are currently searching inside ("all" by default)
        let activeScope = 'all';
        // Stores the placeholder text and tooltip title for each search scope
        const scopeMeta = {
            all: { placeholder: 'Search name, member, location, date...', title: 'Search filter: All' },
            name: { placeholder: 'Search band or artiste name...', title: 'Search filter: Name' },
            member: { placeholder: 'Search band member...', title: 'Search filter: Member' },
            location: { placeholder: 'Search concert location...', title: 'Search filter: Location' },
            date: { placeholder: 'Search year, album, or tour date...', title: 'Search filter: Date' }
        };

        // Builds a lowercase string of searchable text for one card based on the chosen filter scope
        const getHaystack = (card, scope) => {
            const name = card.getAttribute('data-name') || '';
            const members = card.getAttribute('data-members') || '';
            const places = card.getAttribute('data-places') || '';
            // Combine creation year, first album date, and all tour dates into one string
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

        // Shows or hides cards on the page in real time to match what the user typed
        const applyFilters = () => {
            const q = searchInput.value.trim().toLowerCase();
            let shown = 0; // Total matching cards across all sections

            sections.forEach((sec) => {
                const secCards = Array.from(sec.querySelectorAll('.artist-card'));
                let secShown = 0; // Matching cards in this specific section (Artistes or Bands)

                secCards.forEach((card) => {
                    // Show card if search box is empty OR if its searchable text includes the query
                    const ok = !q || getHaystack(card, activeScope).includes(q);
                    card.style.display = ok ? 'flex' : 'none';
                    if (ok) secShown++;
                });

                // Update the section badge count (e.g., "12")
                const countEl = sec.querySelector('[data-section-count]');
                if (countEl) countEl.textContent = String(secShown);
                // Hide the entire section heading if it has zero matches
                sec.style.display = secShown > 0 ? '' : 'none';
                shown += secShown;
            });

            // Show the "No artistes or bands match your search" message if nothing matched
            if (cards.length && noMatchEl) {
                noMatchEl.style.display = shown === 0 ? 'block' : 'none';
            }
        };

        // Autocomplete suggestions powered by /api/search?q=...&by=...
        let fetchCtrl = null;     // Lets us cancel an older API request if the user types again
        let suggestTimer = null;  // Timer used to "debounce" (wait briefly before calling the API)
        let activeIdx = -1;       // Tracks which suggestion is highlighted with arrow keys (-1 = none)

        // Hides and empties the autocomplete suggestion dropdown
        const closeSuggest = () => {
            if (!suggestBox) return;
            suggestBox.classList.remove('open');
            suggestBox.innerHTML = '';
            activeIdx = -1;
        };

        // Hides the filter dropdown menu and updates its accessibility state
        const closeFilterMenu = () => {
            if (!filterMenu || !filterBtn) return;
            filterMenu.classList.remove('open');
            filterBtn.setAttribute('aria-expanded', 'false');
        };

        // Switches the active search scope, updates UI indicators, and re-runs filtering
        const setScope = (scope) => {
            activeScope = scopeMeta[scope] ? scope : 'all';
            const meta = scopeMeta[activeScope];
            searchInput.placeholder = meta.placeholder;

            if (filterBtn) {
                // Show the blue indicator dot/highlight whenever a specific filter is selected
                filterBtn.classList.toggle('has-filter', activeScope !== 'all');
                filterBtn.title = meta.title;
            }

            // Mark only the chosen menu option as active and checked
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

        // Builds the clickable suggestion links returned by the Go /api/search endpoint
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

        // Requests live autocomplete suggestions from the Go server
        const fetchSuggestions = (q) => {
            if (!suggestBox) return;
            const clean = q.trim();
            if (!clean) {
                closeSuggest();
                return;
            }
            // Cancel any previous in-flight request so old results never overwrite newer ones
            if (fetchCtrl) fetchCtrl.abort();
            fetchCtrl = new AbortController();

            // Build the API URL, adding &by=... only when a specific filter scope is chosen
            const url = '/api/search?q=' + encodeURIComponent(clean) +
                (activeScope !== 'all' ? '&by=' + encodeURIComponent(activeScope) : '');

            fetch(url, { signal: fetchCtrl.signal })
                .then((r) => (r.ok ? r.json() : []))
                .then((hits) => renderSuggestions(hits))
                .catch(() => {}); // Silently ignore aborted requests or network errors
        };

        // Runs whenever the user types in the search box
        searchInput.addEventListener('input', () => {
            closeFilterMenu();
            applyFilters();
            // Wait 110ms after the user stops typing before calling the API (debounce)
            clearTimeout(suggestTimer);
            const val = searchInput.value;
            suggestTimer = setTimeout(() => fetchSuggestions(val), 110);
        });

        // Lets users navigate suggestions with Up/Down arrows, open with Enter, or close with Escape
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

        // Re-open suggestions when clicking back into a non-empty search box
        searchInput.addEventListener('focus', () => {
            closeFilterMenu();
            if (searchInput.value.trim()) fetchSuggestions(searchInput.value);
        });

        // Toggle the filter menu open/closed when clicking the funnel icon button
        filterBtn?.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevents the document click listener from immediately closing the menu
            if (!filterMenu) return;
            const opening = !filterMenu.classList.contains('open');
            closeSuggest();
            filterMenu.classList.toggle('open', opening);
            filterBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        });

        // Apply the chosen scope when any filter option is clicked
        filterOptions.forEach((opt) => {
            opt.addEventListener('click', () => {
                setScope(opt.getAttribute('data-scope') || 'all');
            });
        });

        // Close open dropdowns when clicking anywhere outside them
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-wrap')) closeSuggest();
            if (!e.target.closest('.filter-wrap')) closeFilterMenu();
        });

        // Also close the filter menu when pressing the Escape key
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
