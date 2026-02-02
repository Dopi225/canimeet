import React, { memo, useCallback } from "react";
import formatDistanceToNow from "date-fns/formatDistanceToNow";
import fr from "date-fns/locale/fr";
import { EllipsisVertical, Trash2, User, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/* Props
  id: string
  title: string
  createdAt: string
  previewImage: string | null
  previewText: string | null
  isActive: boolean
  onOpen: (id) => void
  onRename: (id) => void
  onDelete: (id) => void
*/

const ConversationItem = memo(function ConversationItem({
  id,
  title,
  createdAt,
  previewImage,
  previewText,
  isActive,
  onOpen,
  onRename,
  onDelete,
}) {
  const handleOpen = useCallback(() => onOpen(id), [id, onOpen]);
  const handleRename = useCallback(() => onRename(id), [id, onRename]);
  const handleDelete = useCallback(() => onDelete(id), [id, onDelete]);

  const timeAgo = createdAt
    ? formatDistanceToNow(new Date(createdAt), { addSuffix: true, locale: fr })
    : "";

  return (
    <div
      className={cn(
        "group flex cursor-pointer items-center gap-3 rounded-xl p-3 transition-all",
        isActive ? "bg-neutral-800/80" : "hover:bg-neutral-800/40"
      )}
      onClick={handleOpen}
    >
      {/* Thumbnail */}
      <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-neutral-800/60">
        {previewImage ? (
          <img
            src={previewImage}
            alt="preview"
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <User className="h-6 w-6 text-neutral-400" />
        )}
      </div>

      {/* Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-white">{title}</span>
        <span className="truncate text-xs text-neutral-400">{previewText}</span>
        <span className="text-[10px] text-neutral-500">{timeAgo}</span>
      </div>

      {/* Actions */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="opacity-0 transition-opacity group-hover:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            <EllipsisVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuItem onClick={handleRename}>Renommer</DropdownMenuItem>
          <DropdownMenuItem onClick={handleDelete} className="text-red-500">
            <Trash2 className="mr-2 h-4 w-4" /> Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
});

export default ConversationItem;
