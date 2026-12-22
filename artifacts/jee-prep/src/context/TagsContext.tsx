import { createContext, useContext, ReactNode, useCallback, useMemo } from "react";
import { useLocalStorage } from "@/hooks/useLocalStorage";

export interface Tag {
  id: string;
  name: string;
  color: string;
}

const DEFAULT_TAGS: Tag[] = [
  { id: "tag_pw", name: "PW", color: "#ef4444" },
  { id: "tag_test", name: "Test", color: "#3b82f6" },
];

interface TagsContextType {
  tags: Tag[];
  addTag: (name: string, color: string) => void;
  updateTag: (id: string, name: string, color: string) => void;
  deleteTag: (id: string) => void;
  getTag: (id: string) => Tag | undefined;
}

const TagsContext = createContext<TagsContextType | undefined>(undefined);

export function TagsProvider({ children }: { children: ReactNode }) {
  const [tags, setTags] = useLocalStorage<Tag[]>("jee_tags", DEFAULT_TAGS);

  const addTag = useCallback((name: string, color: string) => {
    if (!name.trim()) return;
    setTags(prev => [...prev, { id: `tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: name.trim(), color }]);
  }, [setTags]);

  const updateTag = useCallback((id: string, name: string, color: string) => {
    setTags(prev =>
      prev.map(t => (t.id === id ? { ...t, name: name.trim() || t.name, color } : t))
    );
  }, [setTags]);

  const deleteTag = useCallback((id: string) => {
    setTags(prev => prev.filter(t => t.id !== id));
  }, [setTags]);

  const getTag = useCallback((id: string) => tags.find(t => t.id === id), [tags]);

  const value = useMemo(
    () => ({ tags, addTag, updateTag, deleteTag, getTag }),
    [tags, addTag, updateTag, deleteTag, getTag],
  );

  return (
    <TagsContext.Provider value={value}>
      {children}
    </TagsContext.Provider>
  );
}

export function useTagsContext() {
  const ctx = useContext(TagsContext);
  if (!ctx) throw new Error("useTagsContext must be inside TagsProvider");
  return ctx;
}
