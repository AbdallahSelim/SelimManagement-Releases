import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { Search, Plus, X, ChevronLeft, ChevronRight, Upload, Loader2, Package, Tag, Edit2, Trash2, Eye, Percent } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { db } from '../db/database';
import { productRepository } from '../db/repositories/ProductRepository';

import { syncQueue } from '../db/sync/queue';

interface Product {
  id: string;
  name: string;
  name_ar: string;
  category: string;
  barcode: string;
  sku: string;
  description: string;
  image_url: string;
  min_stock_alert: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  purchase_price?: number;
  store_price?: number;
  field_price?: number;
  is_on_sale?: boolean;
  sale_price?: number;
  stock_quantity?: number;
  min_qty_for_discount?: number;
  bulk_price?: number;
}

interface Category {
  id: string;
  name: string;
  description: string;
}

interface Store {
  id: string;
  name_en: string;
  name_ar: string;
  is_default: boolean;
}

const ITEMS_PER_PAGE = 10;

export default function Products() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingPrices, setEditingPrices] = useState<{[key: string]: string}>({});
  const [editingStock, setEditingStock] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');

const [formData, setFormData] = useState<{
  name: string;
  name_ar: string;
  category: string;
  barcode: string;
  sku: string;
  description: string;
  image_url: string;
  min_stock_alert: string;
  sale_price?: string;
  store_price?: string;
  field_price?: string;
  purchase_price?: string;
  stock_quantity?: string;
  is_on_sale?: boolean;
  is_active?: boolean;
  min_qty_for_discount?: string;
  bulk_price?: string;
}>({
  name: '',
  name_ar: '',
  category: '',
  barcode: '',
  sku: '',
  description: '',
  image_url: '',
  min_stock_alert: '5',
  purchase_price: '',
  store_price: '',
  field_price: '',
  stock_quantity: '',
  is_on_sale: false,
  is_active: true,
  sale_price: '',
  min_qty_for_discount: '1',
  bulk_price: ''
});

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDescription, setNewCategoryDescription] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchPriceTypes = async () => {
    try {
      const data = await db.price_types.toArray();
    } catch (error) {
      console.error('Error fetching price types:', error);
    }
  };

  const fetchStores = async () => {
    try {
      const data = await db.stores.filter(item => item.is_active === true).toArray();
      setStores(data || []);
    } catch (error) {
      console.error('Error fetching stores:', error);
    }
  };

  const fetchProducts = async () => {
    try {
      setLoading(true);

      let allProducts = await db.products.toArray();
      let filtered = allProducts.filter(p => !p.deleted_at);

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        filtered = filtered.filter(p =>
          p.name.toLowerCase().includes(q) ||
          (p.name_ar || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
        );
      }

      if (categoryFilter) {
        filtered = filtered.filter(p => p.category === categoryFilter);
      }

      filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setTotalCount(filtered.length);

      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const pageItems = filtered.slice(from, from + ITEMS_PER_PAGE);

      if (pageItems.length > 0) {
        const productIds = pageItems.map(p => p.id);
        const targetStoreId = isAdmin ? stores.find(s => s.is_default)?.id : userProfile?.store_id;

        if (targetStoreId) {
          const stocks = await db.product_stock
            .where('product_id')
            .anyOf(productIds)
            .filter(s => s.store_id === targetStoreId)
            .toArray();

          const enrichedData = pageItems.map(product => {
            const stock = stocks.find(s => s.product_id === product.id);
            return {
              ...product,
              purchase_price: product.purchase_price || 0,
              store_price: product.store_price || 0,
              field_price: product.field_price || 0,
              is_on_sale: product.is_on_sale || false,
              sale_price: product.sale_price || 0,
              stock_quantity: stock?.stock_quantity || 0,
              min_qty_for_discount: product.min_qty_for_discount || 1,
              bulk_price: product.bulk_price || 0
            };
          });

          setProducts(enrichedData);
        } else {
          setProducts(pageItems.map(p => ({
            ...p,
            purchase_price: p.purchase_price || 0,
            store_price: p.store_price || 0,
            field_price: p.field_price || 0,
            is_on_sale: p.is_on_sale || false,
            sale_price: p.sale_price || 0,
            stock_quantity: (p as any).stock_quantity || 0,
            min_qty_for_discount: p.min_qty_for_discount || 1,
            bulk_price: p.bulk_price || 0
          })));
        }
      } else {
        setProducts([]);
      }
    } catch (error) {
      console.error('Error fetching products:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const data = await db.categories.filter(item => item.is_active === true).toArray();
      setCategories(data || []);
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchPriceTypes();
    fetchStores();
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [currentPage, searchQuery, categoryFilter]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchProducts();
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploading(true);

      const options = {
        maxSizeMB: 0.1,
        maxWidthOrHeight: 800,
        useWebWorker: true
      };

      const compressedFile = await imageCompression(file, options);

      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(compressedFile);

      try {
        const imageDataUrl = await uploadImageLocally(compressedFile);
        setFormData(prev => ({ ...prev, image_url: imageDataUrl }));
      } catch {
        setImagePreview(URL.createObjectURL(compressedFile));
        console.warn('Image upload failed (offline?), product will be saved without image URL');
      }
    } catch (error) {
      console.error('Error processing image:', error);
      alert('Failed to process image. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const uploadImageLocally = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('File read failed'));
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setUploading(true);

      const defaultStore = stores.find(s => s.is_default);
      if (!defaultStore) {
        alert('No default store found. Please set a default store first.');
        return;
      }

      await productRepository.createWithStock(
        {
          name: formData.name,
          name_ar: formData.name_ar || null,
          category: formData.category || null,
          barcode: formData.barcode || null,
          sku: formData.sku || null,
          description: formData.description || null,
          image_url: formData.image_url || null,
          min_stock_alert: parseInt(formData.min_stock_alert || '5') || 5,
          purchase_price: parseFloat(formData.purchase_price || '0') || 0,
          store_price: parseFloat(formData.store_price || '0') || 0,
          field_price: parseFloat(formData.field_price || '0') || 0,
          is_on_sale: formData.is_on_sale || false,
          is_active: formData.is_active !== undefined ? formData.is_active : true,
          sale_price: parseFloat(formData.sale_price || '0') || 0,
          min_qty_for_discount: parseInt(formData.min_qty_for_discount || '1') || 1,
          bulk_price: parseFloat(formData.bulk_price || '0') || 0
        },
        defaultStore.id,
        parseInt(formData.stock_quantity || '0') || 0
      );

setFormData({
    name: '',
    name_ar: '',
    category: '',
    barcode: '',
    sku: '',
    description: '',
    image_url: '',
    min_stock_alert: '5',
    purchase_price: '',
    store_price: '',
    field_price: '',
    stock_quantity: '',
    is_on_sale: false,
    is_active: true,
    sale_price: '',
    min_qty_for_discount: '1',
    bulk_price: ''
  });
  setImagePreview(null);
  setShowModal(false);
  fetchProducts();
    } catch (error: any) {
      console.error('Error adding product:', error);
      alert(error.message || 'Failed to add product');
    } finally {
      setUploading(false);
    }
  };

  const handleEdit = async (product: Product) => {
    setEditingProduct(product);

    const defaultStore = stores.find(s => s.is_default);
    if (defaultStore) {
      const stocks = await db.product_stock
        .where({ product_id: product.id, store_id: defaultStore.id })
        .toArray();

setFormData({
    name: product.name,
    name_ar: product.name_ar || '',
    category: product.category || '',
    barcode: product.barcode || '',
    sku: product.sku || '',
    description: product.description || '',
    image_url: product.image_url || '',
    min_stock_alert: String(product.min_stock_alert || 5),
    purchase_price: String(product.purchase_price || ''),
    store_price: String(product.store_price || ''),
    field_price: String(product.field_price || ''),
    stock_quantity: String(stocks[0]?.stock_quantity || product.stock_quantity || ''),
    is_on_sale: product.is_on_sale || false,
    is_active: product.is_active !== undefined ? product.is_active : true,
    sale_price: String(product.sale_price || ''),
    min_qty_for_discount: String(product.min_qty_for_discount || 1),
    bulk_price: String(product.bulk_price || '')
  });
  setImagePreview(product.image_url);
} else {
  setFormData({
    name: product.name,
    name_ar: product.name_ar || '',
    category: product.category || '',
    barcode: product.barcode || '',
    sku: product.sku || '',
    description: product.description || '',
    image_url: product.image_url || '',
    min_stock_alert: String(product.min_stock_alert || 5),
    purchase_price: String(product.purchase_price || ''),
    store_price: String(product.store_price || ''),
    field_price: String(product.field_price || ''),
    stock_quantity: String(product.stock_quantity || ''),
    is_on_sale: product.is_on_sale || false,
    is_active: product.is_active !== undefined ? product.is_active : true,
    sale_price: String(product.sale_price || ''),
    min_qty_for_discount: String(product.min_qty_for_discount || 1),
    bulk_price: String(product.bulk_price || '')
  });
  setImagePreview(product.image_url);
}
setShowModal(true);
};

  const handleUpdate = async () => {
    if (!editingProduct) return;

    try {
      setUploading(true);

      await productRepository.update(editingProduct.id, {
        name: formData.name,
        name_ar: formData.name_ar || null,
        category: formData.category || null,
        barcode: formData.barcode || null,
        sku: formData.sku || null,
        description: formData.description || null,
        image_url: formData.image_url || null,
        min_stock_alert: parseInt(formData.min_stock_alert) || 5,
        purchase_price: parseFloat(formData.purchase_price || '0') || 0,
        store_price: parseFloat(formData.store_price || '0') || 0,
        field_price: parseFloat(formData.field_price || '0') || 0,
        is_on_sale: formData.is_on_sale || false,
        is_active: formData.is_active !== undefined ? formData.is_active : true,
        sale_price: parseFloat(formData.sale_price || '0') || 0,
        min_qty_for_discount: parseInt(formData.min_qty_for_discount || '1') || 1,
        bulk_price: parseFloat(formData.bulk_price || '0') || 0
      });

      const defaultStore = stores.find(s => s.is_default);
      if (defaultStore) {
        const existingStock = await db.product_stock
          .where({ product_id: editingProduct.id, store_id: defaultStore.id })
          .first();

        const newQty = parseInt(formData.stock_quantity || '0') || 0;

        if (existingStock) {
          await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', updated_at: new Date().toISOString() } as any);
          await syncQueue.enqueue('product_stock', 'UPDATE', existingStock.id, { stock_quantity: newQty }, { id: existingStock.id });
        } else {
          const stockId = crypto.randomUUID();
          await db.product_stock.add({
            id: stockId,
            product_id: editingProduct.id,
            store_id: defaultStore.id,
            stock_quantity: newQty,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
            sync_status: 'pending_create',
            device_id: '',
            branch_id: null,
            version: 1,
            last_synced_at: null
          } as any);
          await syncQueue.enqueue('product_stock', 'INSERT', stockId, { product_id: editingProduct.id, store_id: defaultStore.id, stock_quantity: newQty });
        }
      }

      alert('Product updated successfully!');
      resetForm();
      setShowModal(false);
      fetchProducts();
    } catch (error: any) {
      console.error('Error updating product:', error);
      alert(error.message || 'Failed to update product');
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      name_ar: '',
      category: '',
      barcode: '',
      sku: '',
      description: '',
      image_url: '',
      min_stock_alert: '5',
      purchase_price: '',
      store_price: '',
      field_price: '',
      stock_quantity: '',
      is_on_sale: false,
      sale_price: '',
      min_qty_for_discount: '1',
      bulk_price: ''
    });
    setImagePreview(null);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;

    try {
      await productRepository.createCategory({
        name: newCategoryName,
        description: newCategoryDescription,
        is_active: true
      } as any);

      setNewCategoryName('');
      setNewCategoryDescription('');
      fetchCategories();
    } catch (error: any) {
      console.error('Error creating category:', error);
      alert(error.message || 'Failed to create category');
    }
  };

  const handleUpdateCategory = async (id: string) => {
    const category = categories.find(c => c.id === id);
    if (!category) return;

    const newName = prompt('Category Name:', category.name);
    if (!newName || newName.trim() === '') return;

    const newDescription = prompt('Description:', category.description || '');

    try {
      await productRepository.updateCategory(id, {
        name: newName.trim(),
        description: newDescription || null
      } as any);
      fetchCategories();
    } catch (error: any) {
      console.error('Error updating category:', error);
      alert(error.message || 'Failed to update category');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm('Are you sure you want to delete this category?')) return;

    try {
      await productRepository.deleteCategory(id);
      fetchCategories();
    } catch (error: any) {
      console.error('Error deleting category:', error);
      alert(error.message || 'Failed to delete category');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) return;

    try {
      await productRepository.softDelete(id);
      fetchProducts();
    } catch (error) {
      console.error('Error deleting product:', error);
      alert('Failed to delete product');
    }
  };

  const handleViewDetails = (product: Product) => {
    setViewingProduct(product);
    setShowDetailsModal(true);
  };

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

  const getDiscountPercentage = (salePrice: number, regularPrice: number) => {
    if (!salePrice || !regularPrice || salePrice >= regularPrice) return 0;
    return Math.round(((regularPrice - salePrice) / regularPrice) * 100);
  };

  const formatCurrency = (amount: number) => {
    return `${amount.toFixed(2)}`;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/20 p-4 md:p-6 lg:p-8">
      {/* Hero Header */}
      <div className="relative mb-8 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 rounded-2xl" />
        <div className="relative px-6 py-8 md:px-8 md:py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-white/20 backdrop-blur-sm border border-white/30 rounded-2xl flex items-center justify-center shadow-lg">
              <Package className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Products</h1>
              <p className="text-blue-100 text-sm mt-0.5 font-medium">{totalCount} registered products</p>
            </div>
          </div>
          <button
            onClick={() => { resetForm(); setShowModal(true); }}
            className="inline-flex items-center gap-2.5 bg-white text-indigo-700 px-6 py-3.5 rounded-xl font-bold shadow-xl shadow-indigo-900/30 hover:bg-indigo-50 hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] transition-all duration-200"
          >
            <Plus className="w-5 h-5" />
            Add New Product
          </button>
        </div>
      </div>

       {error ? (
         <div className="bg-white rounded-2xl p-10 mb-6 border border-amber-200 shadow-lg">
           <div className="text-center">
             <div className="w-16 h-16 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
               <Tag className="w-8 h-8 text-amber-600" />
             </div>
             <h3 className="text-lg font-bold text-amber-800 mb-2">Database Setup Required</h3>
             <p className="text-amber-700 mb-4">
               The database tables need to be created. Please run the SQL scripts in your Supabase Dashboard.
             </p>
             <a 
               href="https://supabase.com/dashboard/project/gqjquqiihsikhbpzdkik/sql" 
               target="_blank"
               rel="noopener noreferrer"
               className="inline-flex items-center gap-2 px-6 py-3 bg-amber-600 text-white rounded-xl font-bold hover:bg-amber-700 shadow-lg transition-all"
             >
               Open Supabase SQL Editor
             </a>
           </div>
         </div>
       ) : (
         <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-5 mb-6">
           <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
             <div className="relative flex-1">
               <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
               <input
                 type="text"
                 placeholder="Search by name, category, barcode, or SKU..."
                 value={searchQuery}
                 onChange={(e) => setSearchQuery(e.target.value)}
                 className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white transition-all text-sm font-medium"
               />
             </div>
             <select
               value={categoryFilter}
               onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
               className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium min-w-[160px]"
             >
               <option value="">All Categories</option>
               {categories.map(cat => (
                 <option key={cat.id} value={cat.name}>{cat.name}</option>
               ))}
             </select>
             <button
               type="submit"
               className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-200 active:scale-[0.97] transition-all text-sm"
             >
               Search
             </button>
           </form>
         </div>
       )}

       <div className="bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
         <div className="overflow-x-auto">
           <table className="w-full">
             <thead>
               <tr className="bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800">
                 <th className="text-left px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Product</th>
                 <th className="text-left px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Category</th>
                 <th className="text-left px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Barcode</th>
                 <th className="text-left px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">SKU</th>
                 {isAdmin && (
                   <th className="text-right px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Purchase P.</th>
                 )}
                 <th className="text-right px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Store P.</th>
                 <th className="text-right px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Field P.</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Sale</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Bulk P.</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Bulk Qty</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Stock</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Alert</th>
                 <th className="text-center px-5 py-4 text-xs font-bold text-slate-200 uppercase tracking-wider">Actions</th>
               </tr>
             </thead>
             <tbody className="divide-y divide-slate-100">
               {loading ? (
                 <tr>
                   <td colSpan={13} className="px-6 py-20 text-center">
                     <Loader2 className="w-10 h-10 animate-spin mx-auto mb-4 text-indigo-500" />
                     <p className="text-slate-500 font-medium">Loading products...</p>
                   </td>
                 </tr>
               ) : products.length === 0 ? (
                 <tr>
                   <td colSpan={13} className="px-6 py-20 text-center">
                     <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                       <Package className="w-8 h-8 text-slate-300" />
                     </div>
                     <p className="text-slate-600 font-bold text-lg">No products found</p>
                     <p className="text-sm text-slate-400 mt-1">Add your first product to get started</p>
                   </td>
                 </tr>
               ) : (
                 products.map((product, idx) => (
                   <tr key={product.id} className={`group hover:bg-indigo-50/40 transition-all duration-150 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}`}>
                     <td className="px-5 py-4">
                       <div className="flex items-center gap-3">
                         <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-100 to-slate-50 border border-slate-200 flex-shrink-0 overflow-hidden shadow-sm">
                           {product.image_url ? (
                             <img src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
                           ) : (
                             <div className="w-full h-full flex items-center justify-center">
                               <Package className="w-5 h-5 text-slate-300" />
                             </div>
                           )}
                         </div>
                         <div className="min-w-0">
                           <p className="font-bold text-slate-900 text-sm truncate max-w-[180px]">{product.name}</p>
                           <p className="text-xs text-slate-400 font-mono">ID: {product.id.slice(0, 8)}</p>
                         </div>
                       </div>
                     </td>
                     <td className="px-5 py-4">
                       <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold border border-indigo-100">
                         <Tag className="w-3 h-3" />
                         {product.category || 'Uncategorized'}
                       </span>
                     </td>
                     <td className="px-5 py-4">
                       <code className="text-xs bg-slate-100 px-2.5 py-1.5 rounded-lg font-mono text-slate-600 border border-slate-200">{product.barcode || '—'}</code>
                     </td>
                     <td className="px-5 py-4">
                       <code className="text-xs bg-slate-100 px-2.5 py-1.5 rounded-lg font-mono text-slate-600 border border-slate-200">{product.sku || '—'}</code>
                     </td>
                     {isAdmin && (
                       <td className="px-5 py-4 text-right">
                         <span className="text-slate-500 font-medium text-sm">${(product.purchase_price || 0).toFixed(2)}</span>
                       </td>
                     )}
                     <td className="px-5 py-4 text-right">
                       <span className="font-bold text-blue-600 text-sm">${(product.store_price || 0).toFixed(2)}</span>
                     </td>
                     <td className="px-5 py-4 text-right">
                       <span className="font-bold text-violet-600 text-sm">${(product.field_price || 0).toFixed(2)}</span>
                     </td>
                     <td className="px-5 py-4 text-center">
                       {product.is_on_sale ? (
                         <div className="flex flex-col items-center gap-0.5">
                           <span className="inline-flex items-center px-2.5 py-1 bg-rose-50 text-rose-700 rounded-lg text-xs font-bold border border-rose-200">
                             <Percent className="w-3 h-3 mr-1" />
                             ${(product.sale_price || 0).toFixed(2)}
                           </span>
                           <span className="text-[10px] text-rose-500 font-semibold">
                             {getDiscountPercentage(product.sale_price || 0, product.store_price || 0)}% off
                           </span>
                         </div>
                       ) : (
                         <span className="text-slate-300 text-sm">—</span>
                       )}
                     </td>
                     <td className="px-5 py-4 text-center">
                       {(product.bulk_price || 0) > 0 ? (
                         <span className="inline-flex items-center px-2.5 py-1 bg-violet-50 text-violet-700 rounded-lg text-xs font-bold border border-violet-200">
                           ${(product.bulk_price || 0).toFixed(2)}
                         </span>
                       ) : (
                         <span className="text-slate-300 text-sm">—</span>
                       )}
                     </td>
                     <td className="px-5 py-4 text-center">
                       <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold bg-violet-50 text-violet-700 border border-violet-200">
                         {product.min_qty_for_discount || 1}
                       </span>
                     </td>
                     <td className="px-5 py-4 text-center">
                       <span className={`inline-flex items-center justify-center min-w-[36px] h-8 px-2 rounded-lg text-xs font-bold ${
                        (product.stock_quantity || 0) > 10 
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                          : (product.stock_quantity || 0) > 0 
                            ? 'bg-amber-50 text-amber-700 border border-amber-200' 
                            : 'bg-red-50 text-red-700 border border-red-200'
                       }`}>
                         {product.stock_quantity || 0}
                       </span>
                     </td>
                     <td className="px-5 py-4 text-center">
                       <span className="text-slate-500 text-xs font-semibold">{product.min_stock_alert || 5}</span>
                     </td>
                     <td className="px-5 py-4 text-center">
                       <div className="flex items-center justify-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                         <button onClick={() => handleViewDetails(product)} className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-800 text-xs font-bold px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-all">
                           <Eye className="w-3.5 h-3.5" />View
                         </button>
                         {isAdmin && (
                           <>
                             <button onClick={() => handleEdit(product)} className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs font-bold px-2.5 py-1.5 rounded-lg hover:bg-blue-50 border border-transparent hover:border-blue-200 transition-all">
                               <Edit2 className="w-3.5 h-3.5" />Edit
                             </button>
                             <button onClick={() => handleDelete(product.id)} className="inline-flex items-center gap-1 text-red-500 hover:text-red-700 text-xs font-bold px-2 py-1.5 rounded-lg hover:bg-red-50 border border-transparent hover:border-red-200 transition-all">
                               <Trash2 className="w-3.5 h-3.5" />
                             </button>
                           </>
                         )}
                       </div>
                     </td>
                   </tr>
                 ))
               )}
             </tbody>
           </table>
         </div>

         {!loading && products.length > 0 && (
           <div className="px-6 py-5 bg-gradient-to-r from-slate-50 to-slate-100/50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
             <p className="text-sm text-slate-500 font-medium">
               Showing <span className="font-bold text-slate-700">{((currentPage - 1) * ITEMS_PER_PAGE) + 1}</span> to{' '}
               <span className="font-bold text-slate-700">{Math.min(currentPage * ITEMS_PER_PAGE, totalCount)}</span> of{' '}
               <span className="font-bold text-slate-700">{totalCount}</span> products
             </p>
             <div className="flex items-center gap-1.5">
               <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="w-10 h-10 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm">
                 <ChevronLeft className="w-4 h-4 text-slate-600" />
               </button>
               <div className="flex items-center gap-1">
                 {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                   let pageNum;
                   if (totalPages <= 5) pageNum = i + 1;
                   else if (currentPage <= 3) pageNum = i + 1;
                   else if (currentPage >= totalPages - 2) pageNum = totalPages - 4 + i;
                   else pageNum = currentPage - 2 + i;
                   return (
                     <button key={pageNum} onClick={() => setCurrentPage(pageNum)} className={`w-10 h-10 rounded-xl text-sm font-bold transition-all duration-200 ${
                       currentPage === pageNum 
                         ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' 
                         : 'bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 shadow-sm'
                     }`}>
                       {pageNum}
                     </button>
                   );
                 })}
               </div>
               <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="w-10 h-10 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm">
                 <ChevronRight className="w-4 h-4 text-slate-600" />
               </button>
             </div>
           </div>
         )}
     </div>

     {showModal && (
       <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
         <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
           <div className="flex items-center justify-between p-6 border-b border-gray-100">
             <div className="flex items-center gap-3">
               <div className="p-2 bg-primary-100 rounded-lg">
                 {editingProduct ? <Edit2 className="w-5 h-5 text-primary-600" /> : <Plus className="w-5 h-5 text-primary-600" />}
               </div>
               <h2 className="text-xl font-bold text-gray-900">{editingProduct ? 'Edit Product' : 'Add New Product'}</h2>
             </div>
             <button onClick={() => { resetForm(); setShowModal(false); }} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
           </div>
           
           {editingProduct ? (
             <div className="p-6 space-y-5">
               <div>
                 <label className="block text-sm font-semibold text-gray-700 mb-3">Product Image</label>
                 <div className="flex items-center gap-4">
                   <div className="w-24 h-24 border-2 border-dashed border-gray-200 rounded-xl overflow-hidden flex items-center justify-center bg-gray-50">
                     {imagePreview ? <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" /> : <div className="text-center"><Upload className="w-6 h-6 text-gray-400 mx-auto mb-1" /><span className="text-xs text-gray-400">Image</span></div>}
                   </div>
                   <div className="flex-1">
                     <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
                     <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 font-medium">
                       {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Processing...</> : <><Upload className="w-4 h-4" />Change Image</>}
                     </button>
                   </div>
                 </div>
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Product Name <span className="text-red-500">*</span></label><input type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Enter product name" /></div>

               {/* Product Status Section */}
               <div className="border border-gray-200 rounded-lg p-4 bg-emerald-50">
                 <div className="flex items-center justify-between mb-3">
                   <label className="block text-sm font-semibold text-gray-700">Product Status</label>
                   <label className="flex items-center cursor-pointer">
                     <div className="relative">
                       <input
                         type="checkbox"
                         checked={formData.is_active !== undefined ? formData.is_active : true}
                         onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                         className="sr-only peer"
                       />
                       <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-emerald-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                     </div>
                     <span className="ml-2 text-sm font-medium text-gray-700">{formData.is_active ? 'Active' : 'Inactive'}</span>
                   </label>
                 </div>
                 <p className="text-xs text-gray-500">Inactive products will not appear in sales or inventory counts</p>
               </div>

               <div>
                 <label className="block text-sm font-semibold text-gray-700 mb-1.5">Category</label>
                 <div className="flex gap-2">
                   <select value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg bg-white">
                     <option value="">Select category</option>
                     {categories.map(cat => (<option key={cat.id} value={cat.name}>{cat.name}</option>))}
                   </select>
                   <button type="button" onClick={() => setShowCategoryModal(true)} className="px-4 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50"><Plus className="w-5 h-5 text-gray-600" /></button>
                 </div>
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Barcode</label><input type="text" value={formData.barcode} onChange={(e) => setFormData({ ...formData, barcode: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg font-mono" placeholder="Enter barcode" /></div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">SKU</label><input type="text" value={formData.sku} onChange={(e) => setFormData({ ...formData, sku: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg font-mono" placeholder="Enter SKU" /></div>

               <div className="grid grid-cols-3 gap-4">
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Purchase Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.purchase_price} onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Store Price <span className="text-red-500">*</span></label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.store_price} onChange={(e) => setFormData({ ...formData, store_price: e.target.value })} required className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Field Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.field_price} onChange={(e) => setFormData({ ...formData, field_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
               </div>
               <div className="grid grid-cols-2 gap-4">
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Bulk Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.bulk_price} onChange={(e) => setFormData({ ...formData, bulk_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Bulk Quantity</label><input type="number" min="1" value={formData.min_qty_for_discount} onChange={(e) => setFormData({ ...formData, min_qty_for_discount: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="1" /><p className="text-xs text-gray-500 mt-1">Minimum quantity for bulk price</p></div>
               </div>

               {/* Sale/Discount Section */}
               <div className="border border-gray-200 rounded-lg p-4 bg-red-50">
                 <div className="flex items-center justify-between mb-3">
                   <label className="block text-sm font-semibold text-gray-700">On Sale / Discount</label>
                   <label className="flex items-center cursor-pointer">
                     <div className="relative">
                       <input 
                         type="checkbox" 
                         checked={formData.is_on_sale || false}
                         onChange={(e) => setFormData({ ...formData, is_on_sale: e.target.checked })}
                         className="sr-only peer" 
                       />
                       <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600"></div>
                     </div>
                     <span className="ml-2 text-sm font-medium text-gray-700">{formData.is_on_sale ? 'Yes - On Sale' : 'No'}</span>
                   </label>
                 </div>
                 
                 {formData.is_on_sale && (
                   <div>
                     <label className="block text-sm font-semibold text-gray-700 mb-1.5">Sale Price</label>
                     <div className="relative">
                       <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                       <input 
                         type="number" 
                         step="0.01" 
                         min="0" 
                         value={formData.sale_price} 
                         onChange={(e) => setFormData({ ...formData, sale_price: e.target.value })} 
                         className="w-full pl-7 pr-4 py-2.5 border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 bg-white" 
                         placeholder="0.00" 
                       />
                     </div>
                     {formData.store_price && formData.sale_price && (
                       <p className="text-xs text-red-600 mt-1">
                         Discount: {getDiscountPercentage(parseFloat(formData.sale_price || '0'), parseFloat(formData.store_price || '0'))}% off the store price
                       </p>
                     )}
                   </div>
                 )}
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Stock Quantity</label><input type="number" min="0" value={formData.stock_quantity} onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0" /></div>

<div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Min Stock Alert</label><input type="number" min="0" value={formData.min_stock_alert} onChange={(e) => setFormData({ ...formData, min_stock_alert: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="5" /><p className="text-xs text-gray-500 mt-1">Alert when stock falls below this quantity</p></div>


<div className="flex justify-end gap-3 pt-4">
<button type="button" onClick={() => { resetForm(); setShowModal(false); }} className="px-5 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50 font-medium">Cancel</button>
<button type="button" onClick={handleUpdate} disabled={uploading} className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium">{uploading ? 'Updating...' : 'Update Product'}</button>
</div>
</div>
) : (
             <form onSubmit={handleSubmit} className="p-6 space-y-5">
               <div>
                 <label className="block text-sm font-semibold text-gray-700 mb-3">Product Image</label>
                 <div className="flex items-center gap-4">
                   <div className="w-24 h-24 border-2 border-dashed border-gray-200 rounded-xl overflow-hidden flex items-center justify-center bg-gray-50">
                     {imagePreview ? <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" /> : <div className="text-center"><Upload className="w-6 h-6 text-gray-400 mx-auto mb-1" /><span className="text-xs text-gray-400">Image</span></div>}
                   </div>
                   <div className="flex-1">
                     <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
                     <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 font-medium">
                       {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Processing...</> : <><Upload className="w-4 h-4" />Choose Image</>}
                     </button>
                     <p className="text-xs text-gray-500 mt-1.5">Auto-compressed to 100KB</p>
                   </div>
                 </div>
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Product Name <span className="text-red-500">*</span></label><input type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Enter product name" /></div>

               <div>
                 <label className="block text-sm font-semibold text-gray-700 mb-1.5">Category</label>
                 <div className="flex gap-2">
                   <select value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg bg-white">
                     <option value="">Select category</option>
                     {categories.map(cat => (<option key={cat.id} value={cat.name}>{cat.name}</option>))}
                   </select>
                   <button type="button" onClick={() => setShowCategoryModal(true)} className="px-4 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50"><Plus className="w-5 h-5 text-gray-600" /></button>
                 </div>
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Barcode</label><input type="text" value={formData.barcode} onChange={(e) => setFormData({ ...formData, barcode: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg font-mono" placeholder="Enter barcode" /></div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">SKU</label><input type="text" value={formData.sku} onChange={(e) => setFormData({ ...formData, sku: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg font-mono" placeholder="Enter SKU" /></div>

               <div className="grid grid-cols-3 gap-4">
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Purchase Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.purchase_price} onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Store Price <span className="text-red-500">*</span></label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.store_price} onChange={(e) => setFormData({ ...formData, store_price: e.target.value })} required className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Field Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.field_price} onChange={(e) => setFormData({ ...formData, field_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
               </div>
               <div className="grid grid-cols-2 gap-4">
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Bulk Price</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span><input type="number" step="0.01" min="0" value={formData.bulk_price} onChange={(e) => setFormData({ ...formData, bulk_price: e.target.value })} className="w-full pl-7 pr-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0.00" /></div></div>
                 <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Bulk Quantity</label><input type="number" min="1" value={formData.min_qty_for_discount} onChange={(e) => setFormData({ ...formData, min_qty_for_discount: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="1" /><p className="text-xs text-gray-500 mt-1">Minimum quantity for bulk price</p></div>
               </div>

               {/* Sale/Discount Section */}
               <div className="border border-gray-200 rounded-lg p-4 bg-red-50">
                 <div className="flex items-center justify-between mb-3">
                   <label className="block text-sm font-semibold text-gray-700">On Sale / Discount</label>
                   <label className="flex items-center cursor-pointer">
                     <div className="relative">
                       <input 
                         type="checkbox" 
                         checked={formData.is_on_sale || false}
                         onChange={(e) => setFormData({ ...formData, is_on_sale: e.target.checked })}
                         className="sr-only peer" 
                       />
                       <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600"></div>
                     </div>
                     <span className="ml-2 text-sm font-medium text-gray-700">{formData.is_on_sale ? 'Yes - On Sale' : 'No'}</span>
                   </label>
                 </div>
                 
                 {formData.is_on_sale && (
                   <div>
                     <label className="block text-sm font-semibold text-gray-700 mb-1.5">Sale Price</label>
                     <div className="relative">
                       <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                       <input 
                         type="number" 
                         step="0.01" 
                         min="0" 
                         value={formData.sale_price} 
                         onChange={(e) => setFormData({ ...formData, sale_price: e.target.value })} 
                         className="w-full pl-7 pr-4 py-2.5 border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 bg-white" 
                         placeholder="0.00" 
                       />
                     </div>
                     {formData.store_price && formData.sale_price && (
                       <p className="text-xs text-red-600 mt-1">
                         Discount: {getDiscountPercentage(parseFloat(formData.sale_price || '0'), parseFloat(formData.store_price || '0'))}% off the store price
                       </p>
                     )}
                   </div>
                 )}
               </div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Stock Quantity</label><input type="number" min="0" value={formData.stock_quantity} onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="0" /></div>

               <div><label className="block text-sm font-semibold text-gray-700 mb-1.5">Min Stock Alert</label><input type="number" min="0" value={formData.min_stock_alert} onChange={(e) => setFormData({ ...formData, min_stock_alert: e.target.value })} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="5" /><p className="text-xs text-gray-500 mt-1">Alert when stock falls below this quantity</p></div>

               <div className="flex justify-end gap-3 pt-4">
                 <button type="button" onClick={() => { resetForm(); setShowModal(false); }} className="px-5 py-2.5 border border-gray-200 rounded-lg hover:bg-gray-50 font-medium">Cancel</button>
                 <button type="submit" disabled={uploading} className="px-5 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 font-medium">{uploading ? 'Adding...' : 'Add Product'}</button>
               </div>
             </form>
           )}
         </div>
       </div>
     )}

     {showDetailsModal && viewingProduct && (
       <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
         <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
           <div className="flex items-center justify-between p-6 border-b border-gray-100">
             <div className="flex items-center gap-3">
               <div className="p-2 bg-green-100 rounded-lg"><Eye className="w-5 h-5 text-green-600" /></div>
               <h2 className="text-xl font-bold text-gray-900">Product Details</h2>
             </div>
             <button onClick={() => { setViewingProduct(null); setShowDetailsModal(false); }} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
           </div>
           
           <div className="p-6 space-y-6">
             <div className="flex justify-center">
               <div className="w-40 h-40 rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center">
                 {viewingProduct.image_url ? <img src={viewingProduct.image_url} alt={viewingProduct.name} className="w-full h-full object-cover" /> : <Package className="w-16 h-16 text-gray-400" />}
               </div>
             </div>

             <div className="text-center">
               <h3 className="text-2xl font-bold text-gray-900">{viewingProduct.name}</h3>
               {viewingProduct.name_ar && <p className="text-lg text-gray-500">{viewingProduct.name_ar}</p>}
             </div>

             <div className="grid grid-cols-2 gap-4">
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Category</p><p className="font-medium text-gray-900">{viewingProduct.category || 'Uncategorized'}</p></div>
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Barcode</p><p className="font-mono text-gray-900">{viewingProduct.barcode || '-'}</p></div>
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">SKU</p><p className="font-mono text-gray-900">{viewingProduct.sku || '-'}</p></div>
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Stock</p><p className={`font-semibold ${(viewingProduct.stock_quantity || 0) > 10 ? 'text-green-600' : (viewingProduct.stock_quantity || 0) > 0 ? 'text-yellow-600' : 'text-red-600'}`}>{viewingProduct.stock_quantity || 0} units</p></div>
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Min Stock Alert</p><p className="font-medium text-gray-900">{viewingProduct.min_stock_alert || 5} units</p></div>
               <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Status</p><span className={`inline-flex items-center px-2.5 py-1 rounded-full text-sm font-medium ${viewingProduct.is_active !== false ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{viewingProduct.is_active !== false ? 'Active' : 'Inactive'}</span></div>
             </div>

             <div className="border-t border-gray-200 pt-4">
               <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Pricing</p>
               <div className="grid grid-cols-2 gap-4">
                 {isAdmin && <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Purchase Price</p><p className="font-semibold text-gray-900">${(viewingProduct.purchase_price || 0).toFixed(2)}</p></div>}
                 <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Store Price</p><p className="font-semibold text-sky-600">${(viewingProduct.store_price || 0).toFixed(2)}</p></div>
                 <div className="bg-slate-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Field Price</p><p className="font-semibold text-fuchsia-600">${(viewingProduct.field_price || 0).toFixed(2)}</p></div>
                 <div className={`rounded-lg p-4 ${viewingProduct.is_on_sale ? 'bg-red-50' : 'bg-slate-50'}`}>
                   <p className="text-xs font-semibold text-gray-500 uppercase mb-1">Sale Price</p>
                   {viewingProduct.is_on_sale ? (
                     <div>
                       <p className="font-semibold text-red-600">${(viewingProduct.sale_price || 0).toFixed(2)}</p>
                       <p className="text-xs text-red-500">{getDiscountPercentage(viewingProduct.sale_price || 0, viewingProduct.store_price || 0)}% off</p>
                     </div>
                   ) : (
                     <p className="font-semibold text-gray-400">-</p>
                   )}
                 </div>
                 <div className="bg-purple-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Bulk Price</p><p className="font-semibold text-purple-600">${(viewingProduct.bulk_price || 0).toFixed(2)}</p></div>
                 <div className="bg-purple-50 rounded-lg p-4"><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Bulk Quantity</p><p className="font-semibold text-purple-600">{viewingProduct.min_qty_for_discount || 1} units</p></div>
               </div>
             </div>

             {viewingProduct.description && (
               <div className="border-t border-gray-200 pt-4">
                 <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Description</p>
                 <p className="text-gray-700">{viewingProduct.description}</p>
               </div>
             )}

             <div className="border-t border-gray-200 pt-4">
               <div className="grid grid-cols-2 gap-4 text-sm">
                 <div><p className="text-gray-500">Created: {new Date(viewingProduct.created_at).toLocaleDateString()}</p></div>
                 <div><p className="text-gray-500">Updated: {new Date(viewingProduct.updated_at).toLocaleDateString()}</p></div>
               </div>
             </div>

             <div className="flex justify-end pt-4">
               <button onClick={() => { setViewingProduct(null); setShowDetailsModal(false); }} className="px-5 py-2.5 bg-gray-600 text-white rounded-lg hover:bg-gray-700 font-medium">Close</button>
             </div>
           </div>
         </div>
       </div>
     )}

     {showCategoryModal && (
       <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[60]">
         <div className="bg-white rounded-2xl max-w-md w-full max-h-[80vh] overflow-hidden shadow-xl">
           <div className="flex items-center justify-between p-6 border-b border-gray-100">
             <div className="flex items-center gap-3">
               <div className="p-2 bg-primary-100 rounded-lg"><Tag className="w-5 h-5 text-primary-600" /></div>
               <h2 className="text-lg font-bold text-gray-900">Categories</h2>
             </div>
             <button onClick={() => { setNewCategoryName(''); setNewCategoryDescription(''); setShowCategoryModal(false); }} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
           </div>
           
           <div className="p-6 space-y-4">
             <div className="max-h-48 overflow-y-auto space-y-2 border border-gray-100 rounded-lg p-2">
               {categories.length === 0 ? <p className="text-center text-gray-500 py-4">No categories yet</p> : categories.map(category => (
                 <div key={category.id} className="flex items-center justify-between p-2 hover:bg-gray-50 rounded-lg group">
                   <div><p className="font-medium text-gray-900">{category.name}</p>{category.description && <p className="text-xs text-gray-500">{category.description}</p>}</div>
                   <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                     <button onClick={() => handleUpdateCategory(category.id)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded"><Edit2 className="w-4 h-4" /></button>
                     <button onClick={() => handleDeleteCategory(category.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>
                   </div>
                 </div>
               ))}
             </div>

             <div className="border-t border-gray-200 pt-4">
               <h3 className="text-sm font-semibold text-gray-700 mb-3">Add New Category</h3>
               <form onSubmit={handleCreateCategory} className="space-y-3">
                 <div><input type="text" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg" placeholder="Category name" /></div>
                 <div><textarea value={newCategoryDescription} onChange={(e) => setNewCategoryDescription(e.target.value)} rows={2} className="w-full px-4 py-2.5 border border-gray-200 rounded-lg resize-none" placeholder="Description (optional)" /></div>
                 <div className="flex justify-end gap-2">
                   <button type="button" onClick={() => { setNewCategoryName(''); setNewCategoryDescription(''); }} className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg font-medium">Clear</button>
                   <button type="submit" disabled={!newCategoryName.trim()} className="px-4 py-2 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700 disabled:opacity-50 font-medium">Add Category</button>
                 </div>
               </form>
             </div>
           </div>
         </div>
       </div>
     )}
    </div>
  );
}
