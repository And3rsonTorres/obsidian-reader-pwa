import { GraphData, GraphNode, GraphLink } from '@/types/vault';

export interface GraphSimulationOptions {
  repulsion: number;
  linkDistance: number;
  gravity: number;
  damping: number;
}

export class ForceGraphSimulation {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nodes: GraphNode[] = [];
  private links: GraphLink[] = [];
  private options: GraphSimulationOptions;
  private animationFrameId: number | null = null;

  public zoom = 1.0;
  public panX = 0;
  public panY = 0;
  public hoveredNode: GraphNode | null = null;
  public selectedNode: GraphNode | null = null;
  private draggedNode: GraphNode | null = null;

  public onNodeClick?: (node: GraphNode) => void;

  constructor(
    canvas: HTMLCanvasElement,
    options: Partial<GraphSimulationOptions> = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot get 2D canvas context');
    this.ctx = ctx;

    this.options = {
      repulsion: options.repulsion ?? 300,
      linkDistance: options.linkDistance ?? 100,
      gravity: options.gravity ?? 0.05,
      damping: options.damping ?? 0.85
    };

    this.bindEvents();
  }

  public setData(data: GraphData) {
    // Retain positions of existing nodes if possible
    const existingMap = new Map(this.nodes.map(n => [n.id, n]));
    const width = this.canvas.width;
    const height = this.canvas.height;

    this.nodes = data.nodes.map(node => {
      const existing = existingMap.get(node.id);
      return {
        ...node,
        x: existing?.x ?? width / 2 + (Math.random() - 0.5) * 200,
        y: existing?.y ?? height / 2 + (Math.random() - 0.5) * 200,
        vx: 0,
        vy: 0
      };
    });

    this.links = data.links;
    this.start();
  }

  public start() {
    if (this.animationFrameId !== null) return;
    const loop = () => {
      this.tick();
      this.render();
      this.animationFrameId = requestAnimationFrame(loop);
    };
    this.animationFrameId = requestAnimationFrame(loop);
  }

  public stop() {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private tick() {
    const width = this.canvas.width;
    const height = this.canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;

    const nodeMap = new Map(this.nodes.map(n => [n.id, n]));

    // 1. Repulsion between all node pairs
    for (let i = 0; i < this.nodes.length; i++) {
      const n1 = this.nodes[i];
      for (let j = i + 1; j < this.nodes.length; j++) {
        const n2 = this.nodes[j];
        const dx = (n1.x || 0) - (n2.x || 0);
        const dy = (n1.y || 0) - (n2.y || 0);
        const distSq = dx * dx + dy * dy || 1;
        const dist = Math.sqrt(distSq);

        if (dist < 400) {
          const force = this.options.repulsion / distSq;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;

          n1.vx = (n1.vx || 0) + fx;
          n1.vy = (n1.vy || 0) + fy;
          n2.vx = (n2.vx || 0) - fx;
          n2.vy = (n2.vy || 0) - fy;
        }
      }
    }

    // 2. Spring force along links
    for (const link of this.links) {
      const source = nodeMap.get(link.source);
      const target = nodeMap.get(link.target);
      if (!source || !target) continue;

      const dx = (target.x || 0) - (source.x || 0);
      const dy = (target.y || 0) - (source.y || 0);
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const diff = dist - this.options.linkDistance;
      const springForce = diff * 0.04;

      const fx = (dx / dist) * springForce;
      const fy = (dy / dist) * springForce;

      source.vx = (source.vx || 0) + fx;
      source.vy = (source.vy || 0) + fy;
      target.vx = (target.vx || 0) - fx;
      target.vy = (target.vy || 0) - fy;
    }

    // 3. Centering gravity & position update
    for (const node of this.nodes) {
      if (node === this.draggedNode) continue;

      const dx = centerX - (node.x || 0);
      const dy = centerY - (node.y || 0);
      node.vx = (node.vx || 0) + dx * this.options.gravity;
      node.vy = (node.vy || 0) + dy * this.options.gravity;

      node.vx = (node.vx || 0) * this.options.damping;
      node.vy = (node.vy || 0) * this.options.damping;

      node.x = (node.x || 0) + node.vx;
      node.y = (node.y || 0) + node.vy;
    }
  }

  public render() {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;

    ctx.clearRect(0, 0, width, height);

    ctx.save();
    // Apply pan & zoom
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.zoom, this.zoom);

    const nodeMap = new Map(this.nodes.map(n => [n.id, n]));

    // Find connected node IDs if a node is hovered
    const connectedIds = new Set<string>();
    if (this.hoveredNode) {
      connectedIds.add(this.hoveredNode.id);
      for (const link of this.links) {
        if (link.source === this.hoveredNode.id) connectedIds.add(link.target);
        if (link.target === this.hoveredNode.id) connectedIds.add(link.source);
      }
    }

    // Render Links
    for (const link of this.links) {
      const source = nodeMap.get(link.source);
      const target = nodeMap.get(link.target);
      if (!source || !target) continue;

      const isConnected = this.hoveredNode
        ? connectedIds.has(source.id) && connectedIds.has(target.id)
        : true;

      ctx.beginPath();
      ctx.moveTo(source.x || 0, source.y || 0);
      ctx.lineTo(target.x || 0, target.y || 0);

      if (link.type === 'series-sequence') {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isConnected ? 'rgba(245, 158, 11, 0.95)' : 'rgba(245, 158, 11, 0.4)';
        ctx.lineWidth = isConnected ? 2.5 : 1.5;
      } else {
        ctx.setLineDash([]);
        if (this.hoveredNode) {
          ctx.strokeStyle = isConnected ? 'rgba(168, 85, 247, 0.8)' : 'rgba(80, 80, 100, 0.15)';
          ctx.lineWidth = isConnected ? 2 : 1;
        } else {
          ctx.strokeStyle = 'rgba(124, 58, 237, 0.25)';
          ctx.lineWidth = 1;
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Render Nodes
    for (const node of this.nodes) {
      const isHovered = this.hoveredNode?.id === node.id;
      const isConnected = this.hoveredNode ? connectedIds.has(node.id) : true;
      const opacity = this.hoveredNode ? (isConnected ? 1 : 0.25) : 0.9;

      const x = node.x || 0;
      const y = node.y || 0;
      const radius = isHovered ? node.radius * 1.3 : node.radius;

      // Glow effect for hovered node
      if (isHovered) {
        ctx.save();
        ctx.shadowColor = node.color || '#a855f7';
        ctx.shadowBlur = 15;
      }

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);

      // Node Color by type
      let fillColor = node.color;
      if (!fillColor) {
        switch (node.type) {
          case 'book': fillColor = '#38bdf8'; break; // sky blue
          case 'note': fillColor = '#a855f7'; break; // obsidian purple
          case 'tag': fillColor = '#22c55e'; break; // emerald green
          case 'highlight': fillColor = '#eab308'; break; // amber
          case 'chapter': fillColor = '#ec4899'; break; // pink
          default: fillColor = '#94a3b8';
        }
      }

      ctx.fillStyle = fillColor;
      ctx.globalAlpha = opacity;
      ctx.fill();

      // Border ring
      ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = isHovered ? 2 : 1;
      ctx.stroke();

      if (isHovered) {
        ctx.restore();
      }

      // Node label
      if (isHovered || this.zoom > 0.8 || node.type === 'book' || (node.connections > 2)) {
        ctx.font = isHovered ? 'bold 12px Inter, sans-serif' : '10px Inter, sans-serif';
        ctx.fillStyle = isHovered ? '#ffffff' : (isConnected ? 'rgba(220, 221, 222, 0.9)' : 'rgba(120, 120, 140, 0.4)');
        ctx.textAlign = 'center';
        ctx.fillText(node.label, x, y + radius + 12);
      }
    }

    ctx.restore();
  }

  private screenToWorld(sx: number, sy: number) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (sx - rect.left - this.panX) / this.zoom;
    const y = (sy - rect.top - this.panY) / this.zoom;
    return { x, y };
  }

  private findNodeAt(x: number, y: number): GraphNode | null {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const node = this.nodes[i];
      const dx = (node.x || 0) - x;
      const dy = (node.y || 0) - y;
      if (dx * dx + dy * dy <= (node.radius + 6) * (node.radius + 6)) {
        return node;
      }
    }
    return null;
  }

  private isDraggingPan = false;
  private dragStartX = 0;
  private dragStartY = 0;

  private bindEvents() {
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
      const newZoom = Math.max(0.2, Math.min(3.0, this.zoom * zoomFactor));

      const rect = this.canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      this.panX = mouseX - (mouseX - this.panX) * (newZoom / this.zoom);
      this.panY = mouseY - (mouseY - this.panY) * (newZoom / this.zoom);
      this.zoom = newZoom;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const pos = this.screenToWorld(e.clientX, e.clientY);
      const clicked = this.findNodeAt(pos.x, pos.y);

      if (clicked) {
        this.draggedNode = clicked;
      } else {
        this.isDraggingPan = true;
        this.dragStartX = e.clientX - this.panX;
        this.dragStartY = e.clientY - this.panY;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.draggedNode) {
        const pos = this.screenToWorld(e.clientX, e.clientY);
        this.draggedNode.x = pos.x;
        this.draggedNode.y = pos.y;
        this.draggedNode.vx = 0;
        this.draggedNode.vy = 0;
      } else if (this.isDraggingPan) {
        this.panX = e.clientX - this.dragStartX;
        this.panY = e.clientY - this.dragStartY;
      } else {
        const pos = this.screenToWorld(e.clientX, e.clientY);
        this.hoveredNode = this.findNodeAt(pos.x, pos.y);
        this.canvas.style.cursor = this.hoveredNode ? 'pointer' : 'grab';
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.draggedNode) {
        this.draggedNode = null;
      }
      this.isDraggingPan = false;
    });

    this.canvas.addEventListener('click', (e) => {
      const pos = this.screenToWorld(e.clientX, e.clientY);
      const clicked = this.findNodeAt(pos.x, pos.y);
      if (clicked && this.onNodeClick) {
        this.onNodeClick(clicked);
      }
    });
  }
}
