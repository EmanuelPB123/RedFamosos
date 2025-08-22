import 'vis-network';

class ArgentineCelebrityNetwork {
  constructor() {
    this.container = document.getElementById('network');
    this.loading = document.getElementById('loading');
    this.searchInput = document.getElementById('searchInput');
    this.searchBtn = document.getElementById('searchBtn');
    this.resetBtn = document.getElementById('resetBtn');
    this.reloadBtn = document.getElementById('reloadBtn');
    this.limitInput = document.getElementById('limitInput');
    this.relationFilter = document.getElementById('relationFilter');
    this.relevanceFilter = document.getElementById('relevance-filter');
    this.countryFilter = document.getElementById('countryFilter');
    this.nodeCountElement = document.getElementById('node-count');
    this.infoPanel = document.getElementById('info-panel');
    this.closeInfoBtn = document.getElementById('close-info-btn');
    
    this.nodes = new vis.DataSet();
    this.edges = new vis.DataSet();
    this.network = null;
    
    this.init();
  }

  async init() {
    this.loading.style.display = 'flex';
    await this.loadData();
    // Delay network setup slightly to avoid ResizeObserver loop error
    setTimeout(() => {
      this.setupNetwork();
      this.updateStats();
      this.loading.style.display = 'none';
    }, 0);
    this.setupEventListeners();
  }

  async loadData() {
    this.nodes.clear();
    this.edges.clear();
    const limit = this.limitInput.value || 200;
    const relevanceFilter = this.relevanceFilter.value;
    const countryCode = this.countryFilter.value || 'Q414';
    const searchName = this.searchInput.value.trim();

    const relationMap = {
      'spouse': 'wdt:P26', // Cónyuge
      'ex-spouse': 'wdt:P1532', // Ex cónyuge
      'partner': 'wdt:P1029', // Pareja sentimental
      'child': 'wdt:P40', // Hijo
      'parent': 'wdt:P22,wdt:P25' // Padre, Madre
    };
    
    let query;

    if (searchName) {
      // Query for a specific person
      query = `
        SELECT ?person ?personLabel ?related ?relatedLabel ?p WHERE {
          {
            ?person rdfs:label "${searchName}"@es .
            ?person ?p ?related .
          } UNION {
            ?related rdfs:label "${searchName}"@es .
            ?person ?p ?related .
          }
          FILTER(?p IN (wdt:P26, wdt:P1532, wdt:P1029, wdt:P40, wdt:P22, wdt:P25, wdt:P3373))
          SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
        } LIMIT 50
      `;
    } else {
      // General query with filters
      let orderByClause = '';
      if (relevanceFilter === 'popular') {
        orderByClause = 'ORDER BY DESC(?pageviews)';
      }

      query = `
        SELECT ?person ?personLabel ?related ?relatedLabel ?p (SUM(?sitelink) as ?pageviews)
        WHERE {
          ?person wdt:P27 wd:${countryCode}.   # De nacionalidad
          
          ?person ?p ?related.
          FILTER(?p IN (wdt:P26, wdt:P1532, wdt:P1029, wdt:P40, wdt:P22, wdt:P25, wdt:P3373))

          OPTIONAL { 
            ?article schema:about ?person;
                     schema:inLanguage "es";
                     schema:isPartOf <https://es.wikipedia.org/>;
                     wikibase:pageviews ?sitelink.
          }
          SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
        }
        GROUP BY ?person ?personLabel ?related ?relatedLabel ?p
        ${orderByClause}
        LIMIT ${limit}
      `;
    }

    const url = "https://query.wikidata.org/sparql?query=" + encodeURIComponent(query) + "&format=json";
    const res = await fetch(url);
    const data = await res.json();

    const added = new Set();
    const propertyLabelMap = {
      'http://www.wikidata.org/prop/direct/P26': { label: "es cónyuge de", key: 'spouse' },
      'http://www.wikidata.org/prop/direct/P1532': { label: "fue ex cónyuge de", key: 'ex-spouse' },
      'http://www.wikidata.org/prop/direct/P1029': { label: "es pareja de", key: 'partner' },
      'http://www.wikidata.org/prop/direct/P40': { label: "es hijo/a de", key: 'child' },
      'http://www.wikidata.org/prop/direct/P22': { label: "es padre de", key: 'parent' },
      'http://www.wikidata.org/prop/direct/P25': { label: "es madre de", key: 'parent' },
      'http://www.wikidata.org/prop/direct/P3373': { label: "es hermano/a de", key: 'sibling' }
    };

    data.results.bindings.forEach(b => {
      const person = b.personLabel.value;
      const related = b.relatedLabel.value;
      const property = b.p.value;
      const relationInfo = propertyLabelMap[property];

      if (!relationInfo) return; // Skip if property is not in our map

      const relationKey = relationInfo.key;
      const relationLabel = relationInfo.label;
      
      if (!added.has(person)) {
        this.nodes.add({ 
          id: person, 
          label: person, 
          group: 'celebrity',
          color: '#00d4ff',
          font: { color: '#ffffff', size: 14 }
        });
        added.add(person);
      }
      
      if (!added.has(related)) {
        const group = relationKey === 'child' || relationKey === 'parent' ? 'family' : 'related';
        this.nodes.add({ 
          id: related, 
          label: related, 
          group: group,
          color: group === 'family' ? '#ff006e' : '#fbb700',
          font: { color: '#ffffff', size: 12 }
        });
        added.add(related);
      }
      
      this.edges.add({ 
        from: person, 
        to: related, 
        label: relationLabel,
        relationType: relationKey,
        color: this.getRelationColor(relationKey),
        font: { color: '#aaaaaa', size: 10 }
      });
    });
  }

  getRelationColor(relationType) {
    const colors = {
      spouse: '#00ff88',
      'ex-spouse': '#ff4444',
      partner: '#ffaa00',
      child: '#8844ff',
      parent: '#44aaff',
      sibling: '#30c59b'
    };
    return colors[relationType] || '#888888';
  }

  setupNetwork() {
    const options = {
      nodes: {
        shape: 'dot',
        size: 20,
        font: {
          size: 14,
          color: '#ffffff'
        },
        borderWidth: 2,
        shadow: true
      },
      edges: {
        arrows: {
          to: { enabled: true, scaleFactor: 0.5 }
        },
        smooth: {
          type: 'continuous'
        },
        color: { inherit: 'from' },
        width: 1,
        font: {
          size: 10,
          color: '#aaaaaa'
        }
      },
      physics: {
        forceAtlas2Based: {
          gravitationalConstant: -50,
          centralGravity: 0.01,
          springLength: 100,
          springConstant: 0.08
        },
        maxVelocity: 50,
        solver: 'forceAtlas2Based',
        timestep: 0.35,
        stabilization: { iterations: 150 }
      },
      interaction: {
        hover: true,
        tooltipDelay: 200,
        zoomView: true,
        dragView: true
      }
    };

    this.network = new vis.Network(
      this.container,
      { nodes: this.nodes, edges: this.edges },
      options
    );

    this.network.on('click', (params) => {
      if (params.nodes.length > 0) {
        this.showNodeInfo(params.nodes[0]);
      } else {
        this.closeInfoPanel();
      }
    });
  }

  setupEventListeners() {
    this.searchBtn.addEventListener('click', () => this.search());
    this.searchInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.search();
    });
    
    this.reloadBtn.addEventListener('click', () => {
      this.searchInput.value = ''; // Clear search on general reload
      this.reloadGraph();
    });
    this.resetBtn.addEventListener('click', () => this.reset());
    this.relationFilter.addEventListener('change', () => this.filter());
    this.relevanceFilter.addEventListener('change', () => this.reloadGraph());
    this.countryFilter.addEventListener('change', () => this.reloadGraph());
    this.closeInfoBtn.addEventListener('click', () => this.closeInfoPanel());
  }

  search() {
    const query = this.searchInput.value.trim();
    if (query) {
      this.reloadGraph();
    } else {
      // If search is empty, focus on center
      if(this.network) this.network.fit();
    }
  }

  async reloadGraph() {
    this.loading.style.display = 'flex';
    if (this.network) {
      this.network.destroy();
      this.network = null;
    }
    await this.loadData();
    // Delay network setup slightly to avoid ResizeObserver loop error
    setTimeout(() => {
      this.setupNetwork();
      this.updateStats();
      this.loading.style.display = 'none';
    }, 0);
  }

  filter() {
    const relationType = this.relationFilter.value;
    
    if (relationType === 'all') {
      this.edges.forEach(edge => {
        this.edges.update({ id: edge.id, hidden: false });
      });
      this.nodes.forEach(node => {
        this.nodes.update({ id: node.id, hidden: false });
      });
    } else {
      const visibleEdges = this.edges.get({
        filter: edge => edge.relationType === relationType
      });
      
      const visibleNodes = new Set();
      visibleEdges.forEach(edge => {
        visibleNodes.add(edge.from);
        visibleNodes.add(edge.to);
      });

      this.edges.forEach(edge => {
        const shouldHide = edge.relationType !== relationType;
        this.edges.update({ id: edge.id, hidden: shouldHide });
      });
      
      this.nodes.forEach(node => {
        const shouldHide = !visibleNodes.has(node.id);
        this.nodes.update({ id: node.id, hidden: shouldHide });
      });
    }
    this.updateStats();
  }

  reset() {
    this.searchInput.value = '';
    this.relationFilter.value = 'all';
    this.network.fit();
    this.nodes.forEach(node => {
      this.nodes.update({ id: node.id, hidden: false });
    });
    this.edges.forEach(edge => {
      this.edges.update({ id: edge.id, hidden: false });
    });
    this.updateStats();
  }

  showNodeInfo(nodeId) {
    const node = this.nodes.get(nodeId);
    if (!node) {
      this.closeInfoPanel();
      return;
    }

    const connections = this.edges.get({
      filter: edge => (edge.from === nodeId || edge.to === nodeId) && !edge.hidden
    });

    const infoContent = document.getElementById('info-content');
    infoContent.innerHTML = `
      <h3>${node.label}</h3>
      <p><strong>Tipo:</strong> ${node.group === 'celebrity' ? 'Celebridad Principal' : 
        node.group === 'family' ? 'Familiar' : 'Relacionado'}</p>
      <p><strong>Conexiones Visibles:</strong> ${connections.length}</p>
      <div style="margin-top: 1rem;">
        <h4>Relaciones:</h4>
        ${connections.map(edge => {
          const fromNode = this.nodes.get(edge.from);
          const toNode = this.nodes.get(edge.to);
          if (!fromNode || !toNode) return '';
          return `<p style="font-size: 0.9rem; margin: 0.25rem 0;"><strong>${fromNode.label}</strong> ${edge.label} <strong>${toNode.label}</strong></p>`
        }).join('')}
      </div>
    `;
    
    this.infoPanel.classList.remove('hidden');
  }

  closeInfoPanel() {
    this.infoPanel.classList.add('hidden');
  }

  updateStats() {
    if (!this.network) return;
    const visibleNodes = this.nodes.get({
      filter: node => !node.hidden
    });
    this.nodeCountElement.textContent = visibleNodes.length;
  }
}

function closeInfoPanel() {
  document.getElementById('info-panel').classList.add('hidden');
}

new ArgentineCelebrityNetwork();
