// Book titles for showing saved verses as "Genesis 1:1" rather than by book number. Shares the
// `/api/books` request (and its cache) with the rest of the app.
export function useBookTitles() {
  const { data: books } = useFetch('/api/books', { key: 'book-titles' })

  function bookTitle(number) {
    const book = books.value?.find((b) => b.number === Number(number))
    return book?.title || `Book ${number}`
  }

  return { bookTitle }
}
