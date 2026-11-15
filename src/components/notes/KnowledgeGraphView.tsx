'use client';

import React, { useEffect, useRef, useState } from 'react';
import { 
  Sliders, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Search, 
  Filter, 
  Share2,
  BookOpen,
  FileText,
  Tag
} from 'lucide-react';
import { GraphData, GraphNode } from '@/types/vault';
import { ForceGraphSimulation } from '@/lib/graph/forceGraph';

interface KnowledgeGraphViewProps {
  graphData: GraphData;
  onSelectNode: (node: GraphNode) => void;
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  graphData,
  onSelectNode
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simulationRef = useRef<ForceGraphSimulation | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterBooks, setFilterBooks] = useState(true);
  const [filterNotes, setFilterNotes] = useState(true);
  const [filterTags, setFilterTags] = useState(true);

  // Initialize simulation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Resize canvas to parent container
    const updateCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * window.devicePixelRatio;
      canvas.height = rect.height * window.devicePixelRatio;
    };
    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);

    const sim = new ForceGraphSimulation(canvas, {
      repulsion: 250,
      linkDistance: 90,
      gravity: 0.04
    });

    sim.onNodeClick = (node) => {
      onSelectNode(node);
    };

    simulationRef.current = sim;

    return () => {
      sim.stop();
      window.removeEventListener('resize', updateCanvasSize);
    };
  }, [onSelectNode]);

  // Update simulation data when graphData or filters change
  useEffect(() => {
    if (!simulationRef.current) return;

    // Apply type filters
    const filteredNodes = graphData.nodes.filter(n => {
      if (n.type === 'book' && !filterBooks) return false;
      if (n.type === 'note' && !filterNotes) return false;
      if (n.type === 'tag' && !filterTags) return false;
      if (searchQuery && !n.label.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false;
      }
      return true;
    });

    const activeNodeIds = new Set(filteredNodes.map(n => n.id));
    const filteredLinks = graphData.links.filter(
      l => activeNodeIds.has(l.source) && activeNodeIds.has(l.target)
    );

    simulationRef.current.setData({
      nodes: filteredNodes,
      links: filteredLinks
    });
  }, [graphData, filterBooks, filterNotes, filterTags, searchQuery]);

  const handleZoom = (factor: number) => {
    if (simulationRef.current) {
      simulationRef.current.zoom = Math.max(0.2, Math.min(3.0, simulationRef.current.zoom * factor));
    }
  };

  const handleReset = () => {
    if (simulationRef.current && canvasRef.current) {
      simulationRef.current.zoom = 1.0;
      simulationRef.current.panX = 0;
      simulationRef.current.panY = 0;
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#101014] text-[var(--text-normal)] select-none relative overflow-hidden">
      {/* Graph Floating Controls Bar */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
        {/* Search */}
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-2.5 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search graph nodes..."
            className="w-48 bg-[var(--bg-secondary)]/90 backdrop-blur-md text-[var(--text-normal)] placeholder-[var(--text-faint)] text-xs pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent)] shadow-lg"
          />
        </div>

        {/* Filters Toggle */}
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`p-2 rounded-xl backdrop-blur-md border transition-colors shadow-lg ${
            showFilters
              ? 'bg-[var(--accent)] text-white border-purple-400'
              : 'bg-[var(--bg-secondary)]/90 text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
          }`}
          title="Filter Nodes"
        >
          <Filter className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Filter Menu Dropdown */}
      {showFilters && (
        <div className="absolute top-16 left-4 z-20 bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-[var(--border-subtle)] rounded-xl shadow-2xl p-3 text-xs space-y-2 w-48 animate-in fade-in">
          <div className="font-semibold text-[11px] text-[var(--text-faint)] uppercase tracking-wider">
            Node Visibility
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-[var(--text-normal)]">
            <input
              type="checkbox"
              checked={filterBooks}
              onChange={(e) => setFilterBooks(e.target.checked)}
              className="accent-sky-400 rounded"
            />
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400"></span>
            <span>Books</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[var(--text-normal)]">
            <input
              type="checkbox"
              checked={filterNotes}
              onChange={(e) => setFilterNotes(e.target.checked)}
              className="accent-purple-400 rounded"
            />
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
            <span>Vault Notes</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[var(--text-normal)]">
            <input
              type="checkbox"
              checked={filterTags}
              onChange={(e) => setFilterTags(e.target.checked)}
              className="accent-emerald-400 rounded"
            />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span>Tags (#tag)</span>
          </label>
          <div className="pt-1.5 border-t border-[var(--border-subtle)]/50 text-[11px] text-[var(--text-faint)] flex items-center gap-2">
            <span className="w-4 h-0 border-t-2 border-dashed border-amber-400"></span>
            <span>Series Episodes</span>
          </div>
        </div>
      )}

      {/* Floating Zoom & Pan Controls */}
      <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1.5 bg-[var(--bg-secondary)]/90 backdrop-blur-md p-1.5 rounded-xl border border-[var(--border-subtle)] shadow-xl">
        <button
          onClick={() => handleZoom(1.2)}
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => handleZoom(0.8)}
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={handleReset}
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          title="Reset Position"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing block"
      />
    </div>
  );
};
