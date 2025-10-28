import { REPORT_CONFIG } from './config/tableConfigs.js'; 
import { OrdenDetalleService } from './services/OrdenDetalleService.js';
import { OrdenService } from './services/OrdenService.js';
import { ProductoService } from './services/ProductoService.js'; 

const SERVICE_MAP = {
    'orden_detalle': OrdenDetalleService,
    'orden': OrdenService,
    'producto': ProductoService,
};

const TABLES_ALLOWING_CREATE = []; 
const TABLE_NAME = 'orden_detalle';
const MODAL_ID = 'crud-modal';

export class AdminOrdenDetalleManager {

    constructor(displayElementId, modalId = MODAL_ID) {
        this.displayElement = document.getElementById(displayElementId);
        this.modal = document.getElementById(modalId);
        this.modalTitle = document.getElementById('modal-title');
        this.modalBody = document.getElementById('modal-body');
        
        this.currentTable = TABLE_NAME;
        this.currentLinkText = 'Detalles de Orden'; 

        this.fullData = []; 
        this.currentPage = 1;
        this.itemsPerPage = 10;
        this.currentSearchTerm = '';
        
        this.loadingHTML = '<div class="loading-indicator"><i class="fas fa-spinner fa-spin"></i> Cargando datos...</div>';
        this.searchTimeout = null; 

        this.currentOrderDetails = [];
        this.currentOrdenId = null; 

        this.setupModalListeners();
    }

    setupModalListeners() {
        document.getElementById('close-modal-btn')?.addEventListener('click', () => {
            this.modal.classList.remove('active');
        });
        
        this.modal.addEventListener('click', (e) => {
            if (e.target.id === this.modal.id) {
                this.modal.classList.remove('active');
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.modal.classList.remove('active');
            }
        });
    }
    
    filterData() {
        let data = this.fullData;
        const term = this.currentSearchTerm.toLowerCase().trim();
        
        if (term) {
            return data.filter(row => {
                const id_orden = String(row.id_orden || '').toLowerCase();
                return id_orden.includes(term); 
            });
        }
        return data; 
    }

    async loadTable() {
        const tableName = this.currentTable;
        const linkText = this.currentLinkText;
        
        this.displayElement.innerHTML = `
            <div class="table-actions">
                <h2>Vista de Detalles de Órdenes: ${linkText}</h2>
                <span class="record-count">Cargando...</span>
            </div>
            ${this._renderSearchBox()}
            <div id="table-content-wrapper">
                ${this.loadingHTML}
            </div>
        `;

        this.setupSearchAndFilterListeners();
        const detalleService = SERVICE_MAP[tableName];
        const ordenService = SERVICE_MAP['orden'];
        const tableContentWrapper = this.displayElement.querySelector('#table-content-wrapper');

        if (!detalleService || !ordenService) {
            tableContentWrapper.innerHTML = `<p class="error-message">Error: Servicios de Orden y Detalle no encontrados.</p>`;
            return;
        }

        try {
            
            const allOrders = await ordenService.fetchData({ select: 'id, visible' }); 

            const rawDetails = await detalleService.fetchData(); 

            const aggregatedDetailsMap = rawDetails.reduce((acc, detalle) => {
                const ordenId = detalle.id_orden;
                
                if (!acc[ordenId]) {
                    acc[ordenId] = { total_productos: 0 };
                }
                
                if (detalle.visible !== false) {
                    acc[ordenId].total_productos += (detalle.cantidad || 0);
                }
                
                return acc;
            }, {});

            this.fullData = allOrders.map(orden => {
                const aggregated = aggregatedDetailsMap[orden.id] || { total_productos: 0 };
                return {
                    id_orden: orden.id,
                    total_productos: aggregated.total_productos,
                    visible: orden.visible 
                };
            }).filter(orden => orden.total_productos > 0 || orden.visible !== false); 
            
            this.currentPage = 1;
            this.currentSearchTerm = ''; 
            this.renderCurrentPage();

        } catch (e) {
            tableContentWrapper.innerHTML = `<p class="error-message">Error al cargar la tabla ${linkText}: ${e.message}</p>`;
        }
    }

    renderCurrentPage() {
        const filteredData = this.filterData();
        const totalRecords = filteredData.length;
        const totalPages = Math.ceil(totalRecords / this.itemsPerPage);

        if (this.currentPage > totalPages && totalPages > 0) this.currentPage = totalPages;
        if (this.currentPage < 1) this.currentPage = 1;

        const startIndex = (this.currentPage - 1) * this.itemsPerPage;
        const endIndex = startIndex + this.itemsPerPage;
        const dataSlice = filteredData.slice(startIndex, endIndex);
        
        
        const displayHeaders = ['N° ORDEN', 'PRODUCTOS (Total Cantidad)'];

        this.renderTableContent(dataSlice, displayHeaders, totalRecords, totalPages);

        this.enableTableListeners(); 
    }
    
    renderRow(row, indexOffset) { 
        const ordenId = row.id_orden; 
        
        const isVisible = row.visible !== false; 
        const rowClass = isVisible === false ? 'inactive-record' : '';
        
        return `
            <tr data-id="${ordenId}" class="${rowClass}">
                <td>${ordenId}</td>
                <td>${row.total_productos} unidades</td>
                <td class="actions-cell">
                    <button class="btn-action btn-view-details" data-id="${ordenId}" title="Ver Detalles de Productos">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            </tr>
        `;
    }

    renderTableContent(dataSlice, headers, totalRecords, totalPages) {
        const recordText = 'órdenes';
        const currentDataLength = dataSlice.length;
        
        const recordCountSpan = this.displayElement.querySelector('.record-count');
        if (recordCountSpan) {
             recordCountSpan.textContent = `Total: ${totalRecords} ${recordText} (${currentDataLength} en esta página)`;
        }
        
        const tableContentWrapper = this.displayElement.querySelector('#table-content-wrapper');

        if (!dataSlice || dataSlice.length === 0) {
            tableContentWrapper.innerHTML = `<p class="info-message">No se encontraron ${recordText} que contengan productos.</p>`;
            return;
        }

        let tableHTML = `
            <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        ${headers.map(header => `<th>${header.toUpperCase()}</th>`).join('')}
                        <th>ACCIÓN</th>
                    </tr>
                </thead>
                <tbody>
                    ${dataSlice.map((row, index) => this.renderRow(row, (this.currentPage - 1) * this.itemsPerPage + index)).join('')}
                </tbody>
            </table>
            </div>
            ${this._renderPaginationControls(totalPages)}
        `;

        tableContentWrapper.innerHTML = tableHTML;
    }
    
    _renderSearchBox() {
        const searchInstructions = 'Busca solo por N° de Orden';
        return `
            <div class="filter-controls-container">
                <div class="search-box full-width">
                    <div class="input-group">
                        <input type="text" id="table-search-input" placeholder="${searchInstructions}" class="input-text-search" value="${this.currentSearchTerm}">
                        <i class="fas fa-search search-icon"></i>
                    </div>
                </div>
            </div>
        `;
    }
    
    enableTableListeners() {
        this.displayElement.querySelectorAll('.btn-view-details').forEach(button => {
            button.addEventListener('click', (e) => {
                const ordenId = parseInt(e.currentTarget.getAttribute('data-id'));
                this.showDetailsView(ordenId); 
            });
        });
        
        this.setupPaginationListeners();
    }
    
    async showDetailsView(ordenId) {
        this.currentOrdenId = ordenId;
        this.modalTitle.textContent = `Detalles de Productos para la Orden N° ${ordenId}`;
        this.modalBody.innerHTML = this.loadingHTML;
        this.modal.classList.add('active');

        try {
            this.currentOrderDetails = await SERVICE_MAP['orden_detalle'].fetchByOrdenId(ordenId);
            const orden = await SERVICE_MAP['orden'].getById(ordenId);
            const estado = orden.estado || 'N/D';
            
            this.modalBody.innerHTML = this._renderOrderDetailsView(ordenId, estado);

            document.getElementById('details-close-btn')?.addEventListener('click', () => {
                this.modal.classList.remove('active');
            });

        } catch (e) {
            this.modalBody.innerHTML = `<p class="error-message">Error al cargar los detalles de la orden. Por favor, intente de nuevo: ${e.message}</p>`;
        }
    }

   
    _renderOrderDetailsView(ordenId, estado) {
        const totalOrden = this.currentOrderDetails
            .filter(det => det.visible !== false)
            .reduce((acc, det) => acc + ((det.cantidad || 0) * (det.precio_unitario || 0)), 0);
        
        const statusClass = `status-${estado.toLowerCase()}`;
        
        return `
            <div class="details-manager-container view-only" data-orden-id="${ordenId}">
                <div class="order-summary card">
                    <p><strong>N° de Orden:</strong> ${ordenId}</p>
                    <p><strong>Estado Actual:</strong> <span class="order-status-display ${statusClass}">${estado.toUpperCase()}</span></p>
                </div>

                <h3>Productos Incluidos en la Orden</h3>
                
                <div class="table-responsive">
                    <table class="data-table details-table" id="order-details-table">
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th>Cant.</th>
                                <th>P. Unitario</th>
                                <th>Subtotal</th>
                            </tr>
                        </thead>
                        <tbody id="details-table-body">
                            ${this._renderDetailsTableBodyViewOnly()}
                        </tbody>
                    </table>
                </div>

                <div class="order-total-display">
                    <strong>Total Final de la Orden:</strong> 
                    <span id="order-total-amount">$${new Intl.NumberFormat('es-CO').format(totalOrden.toFixed(2))}</span>
                </div>
                
                <div class="form-footer">
                    <button type="button" class="btn-cancel-modal" id="details-close-btn">Cerrar</button>
                </div>
            </div>
        `;
    }

    _renderDetailsTableBodyViewOnly() {
        const activeDetails = this.currentOrderDetails.filter(detalle => detalle.visible !== false);
        
        if (activeDetails.length === 0) {
            return '<tr><td colspan="4" class="info-message">No hay productos activos en esta orden.</td></tr>';
        }

        return activeDetails.map(detalle => {
            const nombreProducto = detalle.nombre || (detalle.p ? detalle.p.nombre : 'Producto Desconocido'); 
            
            const cantidad = detalle.cantidad || 0;
            const precioUnitario = detalle.precio_unitario || 0;
            
            const subtotal = cantidad * precioUnitario;
            
            return `
                <tr data-detalle-id="${detalle.id}">
                    <td>${nombreProducto}</td>
                    <td>${cantidad}</td>
                    <td>$${parseFloat(precioUnitario).toFixed(2)}</td>
                    <td>$${new Intl.NumberFormat('es-CO').format(subtotal.toFixed(2))}</td>
                </tr>
            `;
        }).join('');
    }


    setupSearchAndFilterListeners() {
        const searchInput = this.displayElement.querySelector('#table-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                this.currentSearchTerm = searchInput.value;
                clearTimeout(this.searchTimeout); 
                this.searchTimeout = setTimeout(() => {
                    this.currentPage = 1; 
                    this.renderCurrentPage();
                }, 300); 
            });
        }
    }

    _renderPaginationControls(totalPages) {
        if (totalPages <= 1) return '';

        let pagesHtml = '';
        const maxPagesToShow = 5;
        let startPage = Math.max(1, this.currentPage - Math.floor(maxPagesToShow / 2));
        let endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);

        if (endPage - startPage + 1 < maxPagesToShow) {
            startPage = Math.max(1, endPage - maxPagesToShow + 1);
        }

        for (let i = startPage; i <= endPage; i++) {
            const activeClass = i === this.currentPage ? 'active' : '';
            pagesHtml += `<button class="page-btn ${activeClass}" data-page="${i}">${i}</button>`;
        }

        return `
            <div class="pagination-controls">
                <button class="page-btn" id="first-page-btn" data-page="1" ${this.currentPage === 1 ? 'disabled' : ''}>&laquo;</button>
                <button class="page-btn" id="prev-page-btn" data-page="${this.currentPage - 1}" ${this.currentPage === 1 ? 'disabled' : ''}>&lt;</button>
                ${pagesHtml}
                <button class="page-btn" id="next-page-btn" data-page="${this.currentPage + 1}" ${this.currentPage === totalPages ? 'disabled' : ''}>&gt;</button>
                <button class="page-btn" id="last-page-btn" data-page="${totalPages}" ${this.currentPage === totalPages ? 'disabled' : ''}>&raquo;</button>
            </div>
        `;
    }

    setupPaginationListeners() {
        this.displayElement.querySelectorAll('.page-btn').forEach(button => {
            button.addEventListener('click', (e) => {
                const page = parseInt(e.currentTarget.getAttribute('data-page'));
                if (!isNaN(page) && page >= 1) {
                    this.goToPage(page);
                }
            });
        });
    }

    goToPage(page) {
        const totalRecords = this.filterData().length;
        const totalPages = Math.ceil(totalRecords / this.itemsPerPage);

        if (page >= 1 && page <= totalPages) {
            this.currentPage = page;
            this.renderCurrentPage();
            this.displayElement.querySelector('.data-table')?.scrollIntoView({ behavior: 'smooth' });
        }
    }
}