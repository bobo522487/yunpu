import React from 'react';
import type { BookWorkspaceSearch } from '../domain/bookWorkspaceStep';
import { BookWorkspace } from '../components/BookWorkspace';

interface BooksPageProps {
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

const BooksPage: React.FC<BooksPageProps> = ({ search, onSearchChange }) => {
  return <BookWorkspace search={search} onSearchChange={onSearchChange} />;
};

export default BooksPage;
