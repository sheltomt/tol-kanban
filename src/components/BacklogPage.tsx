import React from 'react';
import { ArrowLeft, GripVertical, ListTodo, Layers3 } from 'lucide-react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Board, Column, Task } from '../types/kanban';
import { KanbanCard } from './KanbanCard';

interface BacklogSectionProps {
  title: string;
  subtitle: string;
  column: Column;
  tasks: Task[];
  onOpenTaskDetail: (task: Task) => void;
}

const BacklogSection: React.FC<BacklogSectionProps> = ({
  title,
  subtitle,
  column,
  tasks,
  onOpenTaskDetail,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id: `backlog-drop:${column.id}`,
    data: { type: 'BacklogSection', columnId: column.id },
  });

  return (
    <section className="min-w-0">
      <header className="flex items-end justify-between gap-3 mb-2">
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{title}</h2>
          <p className="text-[11px] text-zinc-500 mt-0.5">{subtitle}</p>
        </div>
        <span className="text-xs font-mono text-zinc-500 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-full px-2.5 py-1">
          {tasks.length}
        </span>
      </header>
      <div
        ref={setNodeRef}
        className={`min-h-24 rounded-xl border p-2 transition-colors ${
          isOver
            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/40'
        }`}
      >
        <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <KanbanCard
              key={task.id}
              task={task}
              density="compact"
              onOpenDetail={onOpenTaskDetail}
              onDelete={() => {}}
            />
          ))}
        </SortableContext>
        {tasks.length === 0 && (
          <div className="flex items-center justify-center min-h-20 text-xs text-zinc-400">
            Drop items here
          </div>
        )}
      </div>
    </section>
  );
};

interface BacklogPageProps {
  board: Board;
  backlogColumn: Column;
  sprintColumn: Column;
  onBack: () => void;
  onOpenTaskDetail: (task: Task) => void;
}

export const BacklogPage: React.FC<BacklogPageProps> = ({
  board,
  backlogColumn,
  sprintColumn,
  onBack,
  onOpenTaskDetail,
}) => {
  const sprintTasks = board.tasks
    .filter((task) => task.columnId === sprintColumn.id)
    .sort((a, b) => a.order - b.order);
  const backlogTasks = board.tasks
    .filter((task) => task.columnId === backlogColumn.id)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-zinc-100/70 dark:bg-zinc-950">
      <div className="max-w-5xl mx-auto px-4 py-5 md:px-8 md:py-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 mb-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          <ArrowLeft className="w-4 h-4" /> Back to board
        </button>

        <div className="mb-6">
          <p className="text-[10px] uppercase tracking-widest font-semibold text-blue-600 dark:text-blue-400">Product planning</p>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">Backlog</h1>
          <p className="text-sm text-zinc-500 mt-1">Prioritize work by dragging items up and down. Drag between sections to add work to the current sprint or return it to the deep backlog.</p>
        </div>

        <div className="space-y-7">
          <BacklogSection
            title="Current Sprint Backlog"
            subtitle={`Committed work · ${sprintColumn.title}`}
            column={sprintColumn}
            tasks={sprintTasks}
            onOpenTaskDetail={onOpenTaskDetail}
          />
          <div className="border-t border-zinc-200 dark:border-zinc-800" />
          <BacklogSection
            title="Deep Backlog"
            subtitle={`Prioritized future work · ${backlogColumn.title}`}
            column={backlogColumn}
            tasks={backlogTasks}
            onOpenTaskDetail={onOpenTaskDetail}
          />
        </div>
      </div>
    </div>
  );
};
