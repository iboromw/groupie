document.addEventListener('DOMContentLoaded', () => {
    // 1. Live band filter on index.html
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            const cards = document.querySelectorAll('.artist-card');

            cards.forEach((card) => {
                const name = card.getAttribute('data-name').toLowerCase();
                card.style.display = name.includes(query) ? 'flex' : 'none';
            });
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