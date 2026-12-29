import React, { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  pointerWithin,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type {
  DragStartEvent,
  DragOverEvent,
  DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus, X, Search, ExternalLink } from 'lucide-react';
import type { Board, Column, Task, Priority } from '../types/kanban';
import { KanbanColumn } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import { BacklogPage } from './BacklogPage';
import { useAccessibility } from '../context/AccessibilityContext';

interface KanbanBoardProps {
  board: Board;
  onMoveTask: (taskId: string, targetColumnId: string, newOrder: number) => void;
  onAddTask: (taskData: {
    columnId: string;
    title: string;
    description?: string;
    priority: Priority;
    storyPoints?: number;
    assignee?: string;
    tags: string[];
  }) => void;
  onUpdateColumn: (columnId: string, patch: Partial<Column>) => void;
  onDeleteColumn: (columnId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onAddColumn: (title: string) => void;
  onOpenTaskDetail: (task: Task) => void;
  searchQuery?: string;
  priorityFilter?: string | null;
  density?: 'comfortable' | 'compact';
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  board,
  onMoveTask,
  onAddTask,
  onUpdateColumn,
  onDeleteColumn,
  onDeleteTask,
  onAddColumn,
  onOpenTaskDetail,
  searchQuery = '',
  priorityFilter = null,
  density = 'comfortable',
}) => {
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [isAddingCol, setIsAddingCol] = useState(false);
  const [newColTitle, setNewColTitle] = useState('');
  const [activeColumn, setActiveColumn] = useState<Column | null>(null);
  const [columnSearch, setColumnSearch] = useState('');
  const [showBacklogPage, setShowBacklogPage] = useState(false);
  const [backlogColumnId, setBacklogColumnId] = useState<string | null>(null);
  const { announce } = useAccessibility();

  const handleMoveToNextStage = (taskId: string) => {
    const task = board.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const currentColIndex = board.columns.findIndex((c) => c.id === task.columnId);
    if (currentColIndex < 0 || currentColIndex >= board.columns.length - 1) return;
    const nextCol = board.columns[currentColIndex + 1];
    const targetOrder = board.tasks.filter((t) => t.columnId === nextCol.id).length;
    onMoveTask(taskId, nextCol.id, targetOrder);
    announce(`Moved ${task.title} to ${nextCol.title}`);
  };

  const filterTask = (task: Task): boolean => {
    if (priorityFilter && task.priority !== priorityFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    if (task.title.toLowerCase().includes(q)) return true;
    if (task.description?.toLowerCase().includes(q)) return true;
    if (task.assignee?.toLowerCase().includes(q.replace('@', ''))) return true;
    if (task.tags.some((t) => t.toLowerCase().includes(q.replace('#', '')))) return true;
    if (task.priority.toLowerCase() === q.replace('#', '')) return true;
    return false;
  };

  const backlogCollisionDetection = (args: Parameters<typeof closestCorners>[0]) => {
    const pointerCollisions = pointerWithin(args);
    const taskCollisions = pointerCollisions.filter(
      (collision) => !String(collision.id).startsWith('backlog-drop:')
    );
    return taskCollisions.length > 0 ? taskCollisions : closestCorners(args);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const task = board.tasks.find((t) => t.id === active.id);
    if (task) {
      setActiveTask(task);
      announce(`Picked up task: ${task.title}`);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (showBacklogPage) return;
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    const currentTask = board.tasks.find((t) => t.id === activeId);
    if (!currentTask) return;

    const isOverColumn = board.columns.some((c) => c.id === overId);
    if (isOverColumn) {
      if (currentTask.columnId !== overId) {
        onMoveTask(activeId, overId, board.tasks.filter((t) => t.columnId === overId).length);
      }
      return;
    }

    const overTask = board.tasks.find((t) => t.id === overId);
    if (overTask && currentTask.columnId !== overTask.columnId) {
      const overIndex = board.tasks
        .filter((t) => t.columnId === overTask.columnId)
        .findIndex((t) => t.id === overId);
      onMoveTask(activeId, overTask.columnId, overIndex >= 0 ? overIndex : 0);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;

    if (showBacklogPage) {
      const activeId = active.id as string;
      const overId = over.id as string;
      const draggedTask = board.tasks.find((task) => task.id === activeId);
      if (!draggedTask || overId === activeId) return;

      let targetColumnId: string | undefined;
      let targetOrder = 0;
      if (overId.startsWith('backlog-drop:')) {
        targetColumnId = overId.slice('backlog-drop:'.length);
        targetOrder = board.tasks.filter((task) => task.columnId === targetColumnId && task.id !== activeId).length;
      } else {
        const overTask = board.tasks.find((task) => task.id === overId);
        if (!overTask) return;
        targetColumnId = overTask.columnId;
        const targetTasks = board.tasks
          .filter((task) => task.columnId === targetColumnId && task.id !== activeId)
          .sort((a, b) => a.order - b.order);
        const overIndex = targetTasks.findIndex((task) => task.id === overId);
        targetOrder = overIndex >= 0 ? overIndex : targetTasks.length;
      }

      if (targetColumnId) {
        onMoveTask(activeId, targetColumnId, targetOrder);
        const targetColumn = board.columns.find((column) => column.id === targetColumnId);
        announce(`Moved ${draggedTask.title} to ${targetColumn?.title || 'backlog'}`);
      }
      return;
    }

    const activeId = active.id as string;
    const overId = over.id as string;

    const currentTask = board.tasks.find((t) => t.id === activeId);
    if (!currentTask) return;

    if (board.columns.some((c) => c.id === overId)) {
      onMoveTask(activeId, overId, board.tasks.filter((t) => t.columnId === overId).length);
      const col = board.columns.find((c) => c.id === overId);
      if (col) announce(`Moved task ${currentTask.title} to ${col.title}`);
      return;
    }

    const overTask = board.tasks.find((t) => t.id === overId);
    if (overTask) {
      const colTasks = board.tasks.filter((t) => t.columnId === overTask.columnId);
      const newIndex = colTasks.findIndex((t) => t.id === overId);
      onMoveTask(activeId, overTask.columnId, newIndex >= 0 ? newIndex : 0);
      const col = board.columns.find((c) => c.id === overTask.columnId);
      if (col) announce(`Moved task ${currentTask.title} to ${col.title}`);
    }
  };

  const handleCreateColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColTitle.trim()) return;
    onAddColumn(newColTitle.trim());
    announce(`Created column: ${newColTitle.trim()}`);
    setNewColTitle('');
    setIsAddingCol(false);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={showBacklogPage ? backlogCollisionDetection : closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      {showBacklogPage && backlogColumnId && board.columns.find((column) => column.id === backlogColumnId) ? (
        <BacklogPage
          board={board}
          backlogColumn={board.columns.find((column) => column.id === backlogColumnId)!}
          sprintColumn={
            board.columns.find((column) => /sprint|to.?do/i.test(column.title) && column.id !== backlogColumnId)
            || board.columns.find((column) => column.id !== backlogColumnId)!
          }
          onBack={() => setShowBacklogPage(false)}
          onOpenTaskDetail={onOpenTaskDetail}
        />
      ) : (
      <div
        id="kanban-main"
        tabIndex={-1}
        className="flex-1 overflow-x-auto p-4 md:p-6 bg-zinc-100/70 dark:bg-zinc-950 transition-colors focus:outline-none snap-x snap-mandatory md:snap-none"
      >
        <div className="flex items-start gap-4 md:gap-6 min-w-max pb-6 md:pb-8">
          {board.columns.length === 0 ? (
            <div className="flex items-start gap-4" aria-label="Loading workspace columns">
              {['Backlog', 'Sprint To-Do', 'In Progress', 'Done'].map((placeholder) => (
                <div
                  key={placeholder}
                  className="w-[85vw] sm:w-72 min-w-[288px] max-w-[320px] sm:max-w-[288px] bg-white/60 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-850 rounded-xl p-3 flex flex-col gap-3 animate-pulse snap-center"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-200/80 dark:border-zinc-800/60">
                    <span className="text-xs font-mono text-zinc-500 uppercase tracking-wider">{placeholder}</span>
                    <div className="h-4 w-6 bg-zinc-200 dark:bg-zinc-800 rounded-full" />
                  </div>
                  <div className="h-20 bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/50 rounded-lg" />
                  <div className="h-24 bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/50 rounded-lg" />
                  <div className="h-16 bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/50 rounded-lg" />
                </div>
              ))}
            </div>
          ) : (
            board.columns.map((column) => {
              const columnTasks = board.tasks
                .filter((t) => t.columnId === column.id && filterTask(t))
                .sort((a, b) => a.order - b.order);

              return (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  tasks={columnTasks}
                  onOpenTaskDetail={onOpenTaskDetail}
                  onOpenColumnDetail={(selectedColumn) => {
                    if (selectedColumn.title.toLowerCase().includes('backlog')) {
                      const sprintColumn = board.columns.find((column) =>
                        /sprint|to.?do/i.test(column.title) && column.id !== selectedColumn.id
                      ) || board.columns.find((column) => column.id !== selectedColumn.id);
                      if (sprintColumn) {
                        setBacklogColumnId(selectedColumn.id);
                        setShowBacklogPage(true);
                        setActiveColumn(null);
                        return;
                      }
                    }
                    setActiveColumn(selectedColumn);
                    setColumnSearch('');
                  }}
                  onAddTask={onAddTask}
                  onUpdateColumn={onUpdateColumn}
                  onDeleteColumn={onDeleteColumn}
                  onDeleteTask={onDeleteTask}
                  density={density}
                  onMoveTaskToNextStage={handleMoveToNextStage}
                />
              );
            })
          )}

          {/* Add New Column */}
          <div className="w-[85vw] sm:w-72 min-w-[288px] max-w-[320px] sm:max-w-[288px] snap-center">
            {isAddingCol ? (
              <form
                onSubmit={handleCreateColumn}
                className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 shadow-lg"
              >
                <input
                  type="text"
                  autoFocus
                  value={newColTitle}
                  onChange={(e) => setNewColTitle(e.target.value)}
                  placeholder="Column name..."
                  className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-600"
                />
                <div className="flex items-center justify-end gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddingCol(false)}
                    className="px-2 py-1 text-xs text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded transition focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
                  >
                    Add
                  </button>
                </div>
              </form>
            ) : (
              <button
                onClick={() => setIsAddingCol(true)}
                className="w-full flex items-center justify-center gap-1.5 p-3 rounded-xl border border-dashed border-zinc-300 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-700 bg-white/40 hover:bg-white dark:bg-zinc-950/40 dark:hover:bg-zinc-900/40 text-zinc-600 hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-300 transition text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Column</span>
              </button>
            )}
          </div>
        </div>
      </div>

      )}

      {/* Expanded column view: full-width, searchable list for backlog and workflow lanes */}
      {activeColumn && (
        <div
          className="fixed inset-0 z-[100] bg-zinc-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActiveColumn(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="column-detail-title"
            className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <header className="flex items-center gap-3 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500">Workflow lane · {board.title}</p>
                <h2 id="column-detail-title" className="text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">{activeColumn.title}</h2>
                <p className="text-xs text-zinc-500">{board.tasks.filter((task) => task.columnId === activeColumn.id).length} tasks in this lane</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveColumn(null)}
                aria-label="Close task list"
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="px-5 py-3 border-b border-zinc-100 dark:border-zinc-900">
              <label className="relative block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <input
                  autoFocus
                  value={columnSearch}
                  onChange={(event) => setColumnSearch(event.target.value)}
                  placeholder="Search this lane by title, description, assignee, or tag..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              {board.tasks
                .filter((task) => task.columnId === activeColumn.id)
                .filter((task) => {
                  const query = columnSearch.trim().toLowerCase();
                  if (!query) return true;
                  return task.title.toLowerCase().includes(query)
                    || task.description?.toLowerCase().includes(query)
                    || task.assignee?.toLowerCase().includes(query)
                    || task.tags.some((tag) => tag.toLowerCase().includes(query));
                })
                .sort((a, b) => a.order - b.order)
                .map((task) => (
                  <article key={task.id} className="group flex flex-col sm:flex-row sm:items-center gap-3 p-3 sm:px-4 mb-2 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:border-blue-300 dark:hover:border-blue-800 transition">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className={`text-[10px] uppercase font-bold tracking-wide px-2 py-0.5 rounded-full ${
                          task.priority === 'urgent' ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                          : task.priority === 'high' ? 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300'
                          : task.priority === 'medium' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                          : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400'
                        }`}>{task.priority}</span>
                        {task.storyPoints !== undefined && <span className="text-[10px] font-mono text-zinc-500">{task.storyPoints} SP</span>}
                        {task.assignee && <span className="text-[10px] text-zinc-500">· {task.assignee}</span>}
                      </div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{task.title}</h3>
                      {task.description && <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{task.description}</p>}
                      {task.tags.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2">{task.tags.map((tag) => <span key={tag} className="text-[10px] px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400">#{tag}</span>)}</div>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-[10px] text-zinc-500">
                        Move to
                        <select
                          value={task.columnId}
                          onChange={(event) => {
                            const target = board.columns.find((column) => column.id === event.target.value);
                            if (!target) return;
                            onMoveTask(task.id, target.id, board.tasks.filter((item) => item.columnId === target.id).length);
                            if (target.id !== activeColumn.id) announce(`Moved ${task.title} to ${target.title}`);
                          }}
                          className="block mt-1 max-w-40 text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-800 dark:text-zinc-200"
                        >
                          {board.columns.map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => { setActiveColumn(null); onOpenTaskDetail(task); }}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </article>
                ))}
              {board.tasks.filter((task) => task.columnId === activeColumn.id).filter((task) => {
                const query = columnSearch.trim().toLowerCase();
                return !query || task.title.toLowerCase().includes(query) || task.description?.toLowerCase().includes(query) || task.assignee?.toLowerCase().includes(query) || task.tags.some((tag) => tag.toLowerCase().includes(query));
              }).length === 0 && (
                <div className="py-16 text-center text-sm text-zinc-500">
                  {columnSearch ? 'No tasks match your search.' : 'This lane is empty.'}
                </div>
              )}
            </div>
            <footer className="flex items-center justify-between px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <span className="text-xs text-zinc-500">Select a task to edit it, or move it directly between lanes.</span>
              <button type="button" onClick={() => setActiveColumn(null)} className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900">Close</button>
            </footer>
          </section>
        </div>
      )}

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask ? (
          <div className="rotate-1 shadow-2xl opacity-95">
            <KanbanCard
              task={activeTask}
              onOpenDetail={() => {}}
              onDelete={() => {}}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

