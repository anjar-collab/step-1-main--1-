import { supabase } from "@/integrations/supabase/client";

export type Conversation = {
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
};

export async function listConversations(includeArchived = false) {
  let query = supabase
    .from("conversations")
    .select("id,title,model,pinned,archived,created_at,updated_at")
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(200);
  if (!includeArchived) query = query.eq("archived", false);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Conversation[];
}

export async function createConversation(
  userId: string,
  mode = "auto",
  title = "New chat",
  id?: string,
) {
  const { data, error } = await supabase
    .from("conversations")
    .insert({ ...(id ? { id } : {}), user_id: userId, model: mode, title })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export function groupByDate(items: Conversation[]) {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(now);
  const day = 86_400_000;
  const groups: { label: string; items: Conversation[] }[] = [
    { label: "Disematkan", items: [] },
    { label: "Hari ini", items: [] },
    { label: "Kemarin", items: [] },
    { label: "7 hari terakhir", items: [] },
    { label: "Lebih lama", items: [] },
  ];
  for (const item of items) {
    const t = startOfDay(new Date(item.updated_at));
    if (item.pinned) groups[0]!.items.push(item);
    else if (t === today) groups[1]!.items.push(item);
    else if (t === today - day) groups[2]!.items.push(item);
    else if (t > today - 7 * day) groups[3]!.items.push(item);
    else groups[4]!.items.push(item);
  }
  return groups.filter((g) => g.items.length > 0);
}