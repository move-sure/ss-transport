'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../utils/auth';
import { useRouter } from 'next/navigation';
import supabase from '../utils/supabase';
import { format } from 'date-fns';
import { ChevronDown, ArrowLeft, Building2, User, MapPin, Calendar, FileText, Settings } from 'lucide-react';
import { navigationManager, useInputNavigation } from '../../components/bilty/input-navigation';
import Navbar from '../../components/dashboard/navbar';

// Import all components
import GRNumberSection from '../../components/bilty/grnumber-manager';
import CityTransportSection from '../../components/bilty/city-transport';
import ConsignorConsigneeSection from '../../components/bilty/consignor-consignee';
import { addNewConsignor, addNewConsignee, checkDuplicateConsignor, checkDuplicateConsignee } from '../../components/bilty/consignor-consignee-helper';
import InvoiceDetailsSection from '../../components/bilty/invoice';
import PackageChargesSection from '../../components/bilty/charges';
import { useGRReservation } from '../../utils/grReservation';
import GRLiveStatus from '../../components/bilty/gr-live-status';
import PaymentForm from '../../components/bilty/payment-form';
import PaymentStatus from '../../components/bilty/payment-status';

// ⭐ Lazy-load heavy components (jsPDF + QRCode = ~300KB) — not needed at page load
import dynamic from 'next/dynamic';
const PrintModal = dynamic(() => import('../../components/bilty/print-model'), { ssr: false });
const PrintBilty = dynamic(() => import('../../components/bilty/print-bilty'), { ssr: false });

// Backend API URL — all bilty save/load now goes through the backend
const BILTY_API_URL = 'https://api.movesure.io';

export default function BiltyForm() {
  const { user } = useAuth();
  const router = useRouter();

  // Navigation manager hook
  const navigation = useInputNavigation();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // Edit mode and print states
  const [isEditMode, setIsEditMode] = useState(false);
  const [currentBiltyId, setCurrentBiltyId] = useState(null);
  const [existingBilties, setExistingBilties] = useState([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showPrintBilty, setShowPrintBilty] = useState(false);
  const [savedBiltyData, setSavedBiltyData] = useState(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showBillBookDropdown, setShowBillBookDropdown] = useState(false);

  // Payment management states
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState(null);
  
  // Add reset key to force component re-renders
  const [resetKey, setResetKey] = useState(0);
  
  // ⭐ Server-provided next GR number (from /save response) — used for fast bilty creation
  const serverNextGrNoRef = useRef(null);
  
  // ⭐ Synchronous save guard — prevents duplicate saves (React state is async & unreliable for this)
  const savingRef = useRef(false);
  
  // GR Sequence validation - check if bill book current_number matches last bilty gr_no
  const [grSequenceError, setGrSequenceError] = useState(null);
  
  // State for dropdown data
  const [billBooks, setBillBooks] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [cities, setCities] = useState([]);
  const [transports, setTransports] = useState([]);
  const [transportByCityId, setTransportByCityId] = useState({});
  const [rates, setRates] = useState([]);
  const [consignors, setConsignors] = useState([]);
  const [consignees, setConsignees] = useState([]);
  const [branchData, setBranchData] = useState(null);
  const [fromCityName, setFromCityName] = useState('');
  const [toCityName, setToCityName] = useState('');
  
  // ⭐ Backend rate caches — populated from /api/bilty/rates/all and /api/bilty/rates/default
  const [consignorRatesByCity, setConsignorRatesByCity] = useState({});
  const [consigneeRatesByCity, setConsigneeRatesByCity] = useState({});
  const [defaultRateByCityId, setDefaultRateByCityId] = useState({});
  const [selectedConsignorId, setSelectedConsignorId] = useState(null);
  
  // Selected bill book
  const [selectedBillBook, setSelectedBillBook] = useState(null);

  // ⭐ GR RESERVATION SYSTEM - Multi-user concurrent bilty creation
  const grReservation = useGRReservation({
    userId: user?.id,
    userName: user?.name || user?.username,
    branchId: user?.branch_id,
    selectedBillBook: selectedBillBook,
    isEditMode: isEditMode,
    enabled: !loading && !!user?.id && !!user?.branch_id
  });

    // Form data
  const [formData, setFormData] = useState({
    gr_no: '',
    branch_id: '',
    staff_id: '',
    from_city_id: '',
    to_city_id: '',
    bilty_date: format(new Date(), 'yyyy-MM-dd'),
    delivery_type: 'godown-delivery',
    consignor_name: '',
    consignor_gst: '',
    consignor_number: '',
    consignee_name: '',
    consignee_gst: '',
    consignee_number: '',
    transport_name: '',
    transport_gst: '',
    transport_number: '',
    transport_id: null,
    payment_mode: 'to-pay',
    contain: '',
    invoice_no: '',
    invoice_value: 0,
    invoice_date: format(new Date(), 'yyyy-MM-dd'),    e_way_bill: '',
    document_number: '',
    no_of_pkg: 0,
    wt: 0,
    rate: 0,
    labour_rate: 20,
    pvt_marks: '',
    freight_amount: 0,
    labour_charge: 0,
    bill_charge: 50,    toll_charge: 20,
    dd_charge: 0,
    other_charge: 0,
    pf_charge: 0,
    total: 70,
    remark: '',
    short_packages_count: 0,
    is_advance_bilty: false,
    saving_option: 'SAVE'
  });
  // Load initial data
  useEffect(() => {
    if (user?.branch_id) {
      // Set branch_id in formData immediately when user is available
      setFormData(prev => ({ 
        ...prev, 
        branch_id: user.branch_id 
      }));
      loadInitialData();
    }
  }, [user]);

  // Check for edit data from bilty list after initial data is loaded
  useEffect(() => {
    if (!loading && cities.length > 0) {
      checkForEditData();
    }
  }, [loading, cities]);

  // ⭐ GR SEQUENCE VALIDATION — handled by backend /validate endpoint now
  // The grReservation hook calls validateBillBook on load and auto-fixes current_number.
  // We use billBookValidation from the hook to detect issues.
  useEffect(() => {
    if (!selectedBillBook || isEditMode || loading) {
      setGrSequenceError(null);
      return;
    }
    // If backend validation detected and fixed an issue, show info briefly
    if (grReservation.billBookValidation?.fixed) {
      console.log('🔧 Backend auto-fixed current_number:', grReservation.billBookValidation.old_current_number, '→', grReservation.billBookValidation.new_current_number);
      setGrSequenceError(null);
    }
  }, [selectedBillBook, isEditMode, loading, grReservation.billBookValidation]);

  // ⭐ SYNC RESERVED GR NUMBER into form data
  // When reservation system provides a GR number, use it instead of the local generateGRNumber
  useEffect(() => {
    if (grReservation.reservedGRNo && !isEditMode && !loading) {
      console.log('🎫 Syncing reserved GR into form:', grReservation.reservedGRNo);
      setFormData(prev => ({
        ...prev,
        gr_no: grReservation.reservedGRNo
      }));
      setGrSequenceError(null);
    }
  }, [grReservation.reservedGRNo, isEditMode, loading]);

  // ⭐ SHOW FIRST AVAILABLE GR when user has NO reservation
  // Uses the backend /next-available list instead of local calculation
  useEffect(() => {
    if (isEditMode || loading || grReservation.hasReservation) return;
    const available = grReservation.nextAvailable;
    if (available && available.length > 0) {
      const firstGR = available[0].gr_no;
      setFormData(prev => {
        if (prev.gr_no !== firstGR) {
          console.log('📋 Setting suggested GR from backend:', firstGR);
          return { ...prev, gr_no: firstGR };
        }
        return prev;
      });
    }
  }, [grReservation.nextAvailable, isEditMode, loading, grReservation.hasReservation]);

  // ⭐ Fix GR sequence via backend API
  const fixGRSequence = async (newCurrentNumber) => {
    if (!selectedBillBook) return;

    try {
      const result = await grReservation.fixSequence(
        newCurrentNumber ? parseInt(newCurrentNumber) : null
      );
      if (result?.fixed) {
        const updatedBook = { ...selectedBillBook, current_number: result.new_current_number };
        setSelectedBillBook(updatedBook);
        setGrSequenceError(null);
        // Refresh next available GRs
        grReservation.refreshNextAvailable();
        console.log(`✅ GR sequence fixed via backend: ${result.old_current_number} → ${result.new_current_number}`);
      }
    } catch (err) {
      console.error('❌ Error fixing GR sequence:', err);
      alert('❌ Failed to fix: ' + err.message);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Alt') setShowShortcuts(true);      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (!e.repeat) handleSave(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        if (!e.repeat) handleSave(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        resetForm();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
        e.preventDefault();
        toggleEditMode();
      }      // Alt+N for new bill
      if (e.altKey && e.key === 'n') {
        e.preventDefault();
        resetForm();
      }
      // Alt+C for challan page
      if (e.altKey && e.key === 'c') {
        e.preventDefault();
        router.push('/challan');
      }
    };

    const handleKeyUp = (e) => {
      if (e.key === 'Alt') setShowShortcuts(false);
    };
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [formData, selectedBillBook, isEditMode, currentBiltyId]);

  // ⭐ CONSIGNOR RATE FETCH — separate effect to avoid abort on formData change
  // AbortController only cancels if a NEW consignor is selected (not on formData change)
  useEffect(() => {
    let consignorAbortController = null;
    
    const handleConsignorSelection = async (event) => {
      const { consignor, cityId } = event.detail;
      console.log('🎯 Consignor selected:', consignor.company_name, 'ID:', consignor.id);
      
      setSelectedConsignorId(consignor.id || null);
      
      if (!consignor.id) {
        // New consignor typed (no ID yet) — clear consignor rates, keep defaults
        setConsignorRatesByCity({});
        return;
      }
      
      // Cancel any in-flight consignor rate fetch (only if switching consignor)
      if (consignorAbortController) consignorAbortController.abort();
      consignorAbortController = new AbortController();
      
      try {
        // Fetch BOTH consignor-specific and default rates in one call
        const res = await fetch(
          `${BILTY_API_URL}/api/bilty/rates/all?consignor_id=${consignor.id}&branch_id=${user.branch_id}`,
          { signal: consignorAbortController.signal }
        );
        const result = await res.json();
        
        if (result.status === 'success') {
          const data = result.data;
          setConsignorRatesByCity(data.consignor_rates_by_city || {});
          setDefaultRateByCityId(data.default_rate_by_city_id || {});
          console.log('✅ Cached consignor rates for', Object.keys(data.consignor_rates_by_city || {}).length, 'cities');
          
          // If city is already selected, apply rate immediately
          if (cityId) {
            const cityRates = (data.consignor_rates_by_city || {})[cityId];
            if (cityRates && cityRates.length > 0) {
              const r = cityRates[0];
              console.log('💰 Applying consignor profile rate:', r.rate, r.rate_unit);
              setFormData(prev => ({
                ...prev,
                rate: parseFloat(r.rate) || prev.rate
              }));
            } else {
              // Fallback to default rate
              const defRate = (data.default_rate_by_city_id || {})[cityId];
              if (defRate) {
                console.log('📋 Using default rate:', defRate);
                setFormData(prev => ({ ...prev, rate: parseFloat(defRate) }));
              }
            }
          }
        }
      } catch (err) {
        if (err.name === 'AbortError') return; // Cancelled — newer consignor selected
        console.error('Error fetching consignor rates:', err);
      }
    };

    window.addEventListener('consignorSelected', handleConsignorSelection);

    return () => {
      if (consignorAbortController) consignorAbortController.abort();
      window.removeEventListener('consignorSelected', handleConsignorSelection);
    };
  }, [user?.branch_id]);

  // Safety net: if the consignor/consignee name is cleared (manually, or by a form reset that
  // this effect catches independently of resetForm), drop the cached rate profile too — otherwise
  // it can keep silently applying to whichever party/city comes next.
  useEffect(() => {
    if (!formData.consignor_name) setConsignorRatesByCity({});
  }, [formData.consignor_name]);

  useEffect(() => {
    if (!formData.consignee_name) setConsigneeRatesByCity({});
  }, [formData.consignee_name]);

  // ⭐ CONSIGNEE RATE FETCH — mirrors the consignor rate fetch above.
  // Consignee profile rate takes priority over consignor profile rate when both exist (business decision).
  useEffect(() => {
    let consigneeAbortController = null;

    const handleConsigneeSelection = async (event) => {
      const { consignee, cityId } = event.detail;
      console.log('🎯 Consignee selected:', consignee.company_name, 'ID:', consignee.id);

      if (!consignee.id) {
        setConsigneeRatesByCity({});
        return;
      }

      if (consigneeAbortController) consigneeAbortController.abort();
      consigneeAbortController = new AbortController();

      try {
        const res = await fetch(
          `${BILTY_API_URL}/api/bilty/rates/all/consignee?consignee_id=${consignee.id}&branch_id=${user.branch_id}`,
          { signal: consigneeAbortController.signal }
        );
        const result = await res.json();

        if (result.status === 'success') {
          const data = result.data;
          setConsigneeRatesByCity(data.consignee_rates_by_city || {});
          // Same shared `rates` table as consignor defaults — merge in, doesn't hurt if already cached
          if (data.default_rate_by_city_id) {
            setDefaultRateByCityId(prev => ({ ...prev, ...data.default_rate_by_city_id }));
          }
          console.log('✅ Cached consignee rates for', Object.keys(data.consignee_rates_by_city || {}).length, 'cities');

          // If city is already selected, apply rate immediately — consignee profile wins over consignor's
          if (cityId) {
            const cityRates = (data.consignee_rates_by_city || {})[cityId];
            if (cityRates && cityRates.length > 0) {
              const r = cityRates[0];
              console.log('💰 Applying consignee profile rate:', r.rate, r.rate_unit);
              setFormData(prev => ({
                ...prev,
                rate: parseFloat(r.rate) || prev.rate
              }));
            }
          }
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Error fetching consignee rates:', err);
      }
    };

    window.addEventListener('consigneeSelected', handleConsigneeSelection);

    return () => {
      if (consigneeAbortController) consigneeAbortController.abort();
      window.removeEventListener('consigneeSelected', handleConsigneeSelection);
    };
  }, [user?.branch_id]);

  // Navigation manager lifecycle management
  useEffect(() => {
    // Activate navigation manager when component mounts
    navigation.setActive(true);
    
    // Clear navigation manager when component unmounts or resets
    return () => {
      navigation.clear();
    };
  }, [navigation]);

  // Clear navigation when form resets
  useEffect(() => {
    if (resetKey > 0) {
      navigation.clear();
    }
  }, [resetKey, navigation]);

  const checkForEditData = async () => {
    try {
      // Check if there's edit data from bilty list
      const editData = localStorage.getItem('editBiltyData');
      if (editData) {
        const { biltyId, grNo, editMode } = JSON.parse(editData);
        
        if (editMode && biltyId) {
          console.log('Loading bilty for edit via backend:', { biltyId, grNo });
          
          // Load the full bilty data from backend (includes city names)
          const res = await fetch(`${BILTY_API_URL}/api/bilty/${biltyId}`);
          const result = await res.json();
          
          if (result.status !== 'success' || !result.data?.bilty) {
            console.error('Error loading bilty for edit:', result.message);
            alert('Error loading bilty data for editing');
            localStorage.removeItem('editBiltyData');
            return;
          }

          const fullBilty = result.data.bilty;
          const fromCityData = result.data.from_city;
          const toCityData = result.data.to_city;
          
          console.log('Loaded bilty data from backend:', fullBilty);
          
          // Set form data with the existing bilty
          setFormData({
            ...fullBilty,
            bilty_date: format(new Date(fullBilty.bilty_date), 'yyyy-MM-dd'),
            invoice_date: fullBilty.invoice_date ? format(new Date(fullBilty.invoice_date), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
            pf_charge: fullBilty.pf_charge || 0,
            labour_rate: fullBilty.labour_rate !== undefined && fullBilty.labour_rate !== null ? fullBilty.labour_rate : 20,
            consignor_name: fullBilty.consignor_name || '',
            consignor_gst: fullBilty.consignor_gst || '',
            consignor_number: fullBilty.consignor_number || '',
            consignee_name: fullBilty.consignee_name || '',
            consignee_gst: fullBilty.consignee_gst || '',
            consignee_number: fullBilty.consignee_number || '',
            transport_name: fullBilty.transport_name || '',
            transport_gst: fullBilty.transport_gst || '',
            transport_number: fullBilty.transport_number || '',
            transport_id: fullBilty.transport_id || null,
            contain: fullBilty.contain || '',
            invoice_no: fullBilty.invoice_no || '',
            e_way_bill: fullBilty.e_way_bill || '',
            document_number: fullBilty.document_number || '',
            pvt_marks: fullBilty.pvt_marks || '',
            remark: fullBilty.remark || ''
          });
          
          // Set edit mode
          setIsEditMode(true);
          setCurrentBiltyId(biltyId);
          
          // Set city names from backend response
          if (fromCityData?.city_name) setFromCityName(fromCityData.city_name);
          if (toCityData?.city_name) setToCityName(toCityData.city_name);
          
          // Clear the localStorage data
          localStorage.removeItem('editBiltyData');
          
          console.log('Edit mode set successfully');
        }
      }
    } catch (error) {
      console.error('Error checking edit data:', error);
      localStorage.removeItem('editBiltyData');
    }
  };

  const loadInitialData = async () => {
    try {
      setLoading(true);
      
      setFormData(prev => ({
        ...prev,
        branch_id: user.branch_id,
        staff_id: user.id
      }));

      // Load ALL data in parallel — backend APIs + Supabase bilties list
      // ⭐ Auto-retry on "resource temporarily unavailable" / server errors
      const MAX_LOAD_RETRIES = 3;
      const LOAD_RETRY_DELAYS = [1500, 3000, 5000];

      const fetchWithRetry = async (url) => {
        for (let attempt = 0; attempt <= MAX_LOAD_RETRIES; attempt++) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 20000);
          try {
            const res = await fetch(url, { signal: controller.signal });
            clearTimeout(timeout);
            if ([502, 503, 504].includes(res.status) && attempt < MAX_LOAD_RETRIES) {
              console.warn(`⚠️ Load retry ${attempt + 1}/${MAX_LOAD_RETRIES} (HTTP ${res.status}):`, url);
              await new Promise(r => setTimeout(r, LOAD_RETRY_DELAYS[attempt] || 5000));
              continue;
            }
            return res;
          } catch (err) {
            clearTimeout(timeout);
            if (attempt < MAX_LOAD_RETRIES) {
              console.warn(`⚠️ Load retry ${attempt + 1}/${MAX_LOAD_RETRIES} (${err.name}):`, url);
              await new Promise(r => setTimeout(r, LOAD_RETRY_DELAYS[attempt] || 5000));
              continue;
            }
            throw err;
          }
        }
      };
      
      const [refRes, defRatesRes, biltiesResult, companiesResult] = await Promise.all([
        fetchWithRetry(`${BILTY_API_URL}/api/bilty/reference-data?branch_id=${user.branch_id}&user_id=${user.id}`),
        fetchWithRetry(`${BILTY_API_URL}/api/bilty/rates/default?branch_id=${user.branch_id}`),
        supabase
          .from('bilty')
          .select('id, gr_no, consignor_name, consignee_name, bilty_date, total, saving_option')
          .eq('branch_id', user.branch_id)
          .eq('is_active', true)
          .order('created_at', { ascending: false }),
        // Multi-company letterhead — read directly from Supabase; the backend's reference-data
        // endpoint doesn't include a `companies` array yet, so don't depend on data.companies.
        supabase
          .from('companies')
          .select('*')
          .eq('is_active', true)
          .order('company_name')
      ]);
      const result = await refRes.json();
      const defRatesResult = await defRatesRes.json();

      if (result.status !== 'success') {
        console.error('Backend reference-data error:', result.message);
        throw new Error(result.message || 'Failed to load reference data');
      }

      const data = result.data;
      
      // Store default rates lookup
      if (defRatesResult.status === 'success') {
        setDefaultRateByCityId(defRatesResult.data?.rate_by_city_id || {});
        console.log('✅ Loaded default rates for', Object.keys(defRatesResult.data?.rate_by_city_id || {}).length, 'cities');
      }
      
      setBranchData(data.branch);
      setCities(data.cities || []);
      setTransports(data.transports || []);
      setTransportByCityId(data.transport_by_city_id || {});
      setRates(data.rates || []);
      setConsignors(data.consignors || []);
      setConsignees(data.consignees || []);
      setBillBooks(data.bill_books || []);
      setCompanies(companiesResult.data || []);
      setExistingBilties(biltiesResult.data || []);
      
      // Set from city
      if (data.branch) {
        const fromCity = data.cities?.find(c => c.city_code === data.branch.city_code);
        if (fromCity) {
          setFromCityName(fromCity.city_name);
          setFormData(prev => ({ ...prev, from_city_id: fromCity.id }));
        }
      }
      
      // Set default bill book and GR - Only if not editing
      if (data.bill_books?.length > 0 && !localStorage.getItem('editBiltyData')) {
        const defaultBook = data.branch?.default_bill_book_id 
          ? data.bill_books.find(b => b.id === data.branch.default_bill_book_id) || data.bill_books[0]
          : data.bill_books[0];
        
        setSelectedBillBook(defaultBook);
        const grNo = getNextAvailableGR(defaultBook);
        setFormData(prev => ({ ...prev, gr_no: grNo }));
        
        setIsEditMode(false);
        setCurrentBiltyId(null);
      } else if (data.bill_books?.length > 0) {
        const defaultBook = data.branch?.default_bill_book_id 
          ? data.bill_books.find(b => b.id === data.branch.default_bill_book_id) || data.bill_books[0]
          : data.bill_books[0];
        setSelectedBillBook(defaultBook);
      }
      
    } catch (error) {
      if (error.name === 'AbortError') {
        console.error('⏱️ Page load timed out after retries — server may be down');
        alert('Server is not responding after multiple attempts. Please refresh the page.');
      } else {
        console.error('Error loading data:', error);
        alert('Failed to load data. Please refresh the page.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Does this GR number belong to the bill book? Bilties don't store their bill book
  // (company_id is empty on saved rows), so match on the book's prefix / postfix / number range.
  const grBelongsToBook = (grNo, book) => {
    if (!book || !grNo) return true;
    const gr = String(grNo).trim().toUpperCase();
    const prefix = (book.prefix || '').toUpperCase();
    const postfix = (book.postfix || '').toUpperCase();
    if (!gr.startsWith(prefix) || !gr.endsWith(postfix)) return false;
    const middle = gr.slice(prefix.length, gr.length - postfix.length);
    if (!/^\d+$/.test(middle)) return false;
    const num = parseInt(middle, 10);
    const from = book.from_number ?? -Infinity;
    const to = book.to_number ?? Infinity;
    return num >= from && num <= to;
  };

  // The bill book a GR number belongs to (longest prefix/postfix wins, e.g. "B" over no prefix)
  const bookForGr = (grNo) => {
    if (!grNo) return null;
    const matches = billBooks.filter((b) => grBelongsToBook(grNo, b));
    const key = (b) => `${b.prefix || ''}${b.postfix || ''}`.length;
    return matches.sort((a, b) => key(b) - key(a))[0] || null;
  };

  // Edit list shows only the selected bill book's bilties
  const bookBilties = selectedBillBook
    ? existingBilties.filter(b => grBelongsToBook(b.gr_no, selectedBillBook))
    : existingBilties;

  const generateGRNumber = (billBook) => {
    if (!billBook) return '';
    const { prefix, current_number, digits, postfix } = billBook;
    const paddedNumber = String(current_number).padStart(digits, '0');
    return `${prefix || ''}${paddedNumber}${postfix || ''}`;
  };

  // ⭐ getNextAvailableGR now uses backend /next-available data
  // Kept as a fallback for immediate display before backend responds
  const getNextAvailableGR = (billBook) => {
    // Use backend next-available list if present
    if (grReservation.nextAvailable?.length > 0) {
      return grReservation.nextAvailable[0].gr_no;
    }
    // Fallback to local generation
    return generateGRNumber(billBook);
  };

  const loadExistingBilty = async (bilty) => {
    try {
      const { data: fullBilty, error } = await supabase
        .from('bilty')
        .select('*')
        .eq('id', bilty.id)
        .single();
      
      if (error) throw error;      setFormData({
        ...fullBilty,
        bilty_date: format(new Date(fullBilty.bilty_date), 'yyyy-MM-dd'),
        invoice_date: fullBilty.invoice_date ? format(new Date(fullBilty.invoice_date), 'yyyy-MM-dd') : '',
        pf_charge: fullBilty.pf_charge || 0,
        labour_rate: fullBilty.labour_rate !== undefined && fullBilty.labour_rate !== null ? fullBilty.labour_rate : 20,
        // Ensure all string fields are not null to prevent React errors
        consignor_name: fullBilty.consignor_name || '',
        consignor_gst: fullBilty.consignor_gst || '',
        consignor_number: fullBilty.consignor_number || '',
        consignee_name: fullBilty.consignee_name || '',
        consignee_gst: fullBilty.consignee_gst || '',
        consignee_number: fullBilty.consignee_number || '',
        transport_name: fullBilty.transport_name || '',
        transport_gst: fullBilty.transport_gst || '',
        transport_number: fullBilty.transport_number || '',
        transport_id: fullBilty.transport_id || null,
        contain: fullBilty.contain || '',
        invoice_no: fullBilty.invoice_no || '',
        e_way_bill: fullBilty.e_way_bill || '',
        document_number: fullBilty.document_number || '',
        pvt_marks: fullBilty.pvt_marks || '',
        remark: fullBilty.remark || ''
      });
      
      setCurrentBiltyId(bilty.id);
      setIsEditMode(true);
      
      // Set to city name for display
      if (fullBilty.to_city_id) {
        const city = cities.find(c => c.id === fullBilty.to_city_id);
        if (city) {
          setToCityName(city.city_name);
        }
      }
    } catch (error) {
      console.error('Error loading bilty:', error);
      alert('Error loading bilty data');
    }
  };  const handleSave = async (isDraft = false) => {
    // Prevent multiple simultaneous saves — useRef is synchronous (React state is async & can race)
    if (savingRef.current || saving) {
      console.log('⚠️ Save already in progress, ignoring duplicate request');
      return;
    }
    savingRef.current = true;

    // ⭐ BLOCK SAVE if GR sequence error detected (only for new bilties)
    if (grSequenceError && !isEditMode) {
      console.error('🚨 SAVE BLOCKED: GR sequence error -', grSequenceError.message);
      alert(`❌ SAVE BLOCKED!\n\nGR Number "${grSequenceError.currentGR}" already exists as a saved bilty.\n\nBill book current_number (${grSequenceError.currentNumber}) is NOT ahead of the last bilty.\n\nPlease fix the bill book sequence before creating new bilties.`);
      savingRef.current = false; // ⚠️ Reset guard on early return — was missing, caused save lock-up
      return;
    }

    try {
      setSaving(true);
      console.log('Starting save process via backend API...');
      console.log('Is Draft:', isDraft);
      console.log('Is Edit Mode:', isEditMode);
      console.log('Current Bilty ID:', currentBiltyId);

      // 🆕 Save new consignor/consignee to DB if they were typed (not selected from dropdown)
      if (formData.consignor_name && formData.consignor_name.trim()) {
        const consignorName = formData.consignor_name.trim().toUpperCase();
        const consignorExists = consignors.some(c => 
          c.company_name.trim().toUpperCase() === consignorName
        );
        if (!consignorExists) {
          const isDup = await checkDuplicateConsignor(consignorName);
          if (!isDup) {
            console.log('🆕 Saving new consignor with bilty:', consignorName);
            await addNewConsignor({
              company_name: consignorName,
              gst_num: formData.consignor_gst?.trim() || null,
              number: formData.consignor_number?.trim() || null
            });
          }
        }
      }
      
      if (formData.consignee_name && formData.consignee_name.trim()) {
        const consigneeName = formData.consignee_name.trim().toUpperCase();
        const consigneeExists = consignees.some(c => 
          c.company_name.trim().toUpperCase() === consigneeName
        );
        if (!consigneeExists) {
          const isDup = await checkDuplicateConsignee(consigneeName);
          if (!isDup) {
            console.log('🆕 Saving new consignee with bilty:', consigneeName);
            await addNewConsignee({
              company_name: consigneeName,
              gst_num: formData.consignee_gst?.trim() || null,
              number: formData.consignee_number?.trim() || null
            });
          }
        }
      }

      // Refresh consignor/consignee lists after saving new entries
      refreshConsignorConsigneeData();

      // ⭐ SAVE VIA BACKEND API — single call handles insert/update, rate saving, bill book update
      const saveBook = grBelongsToBook(formData.gr_no, selectedBillBook)
        ? selectedBillBook
        : (bookForGr(formData.gr_no) || selectedBillBook);
      // Backend is the sole authority on current_number — we do NOT calculate it locally
      const savePayload = {
        branch_id: user.branch_id,
        staff_id: user.id,
        gr_no: formData.gr_no?.toString().trim(),
        bilty_date: formData.bilty_date,
        from_city_id: formData.from_city_id || null,
        to_city_id: formData.to_city_id || null,
        delivery_type: formData.delivery_type || 'godown-delivery',
        consignor_name: formData.consignor_name?.toString().trim() || null,
        consignor_gst: formData.consignor_gst?.toString().trim() || null,
        consignor_number: formData.consignor_number?.toString().trim() || null,
        consignee_name: formData.consignee_name?.toString().trim() || null,
        consignee_gst: formData.consignee_gst?.toString().trim() || null,
        consignee_number: formData.consignee_number?.toString().trim() || null,
        transport_name: formData.transport_name?.toString().trim() || null,
        transport_gst: formData.transport_gst?.toString().trim() || null,
        transport_number: formData.transport_number?.toString().trim() || null,
        transport_id: formData.transport_id || null,
        payment_mode: formData.payment_mode || 'to-pay',
        contain: formData.contain?.toString().trim() || null,
        invoice_no: formData.invoice_no?.toString().trim() || null,
        invoice_value: parseFloat(formData.invoice_value) || 0,
        invoice_date: formData.invoice_date || null,
        e_way_bill: formData.e_way_bill ? formData.e_way_bill.toString().trim() : '',
        document_number: formData.document_number?.toString().trim() || null,
        no_of_pkg: parseInt(formData.no_of_pkg) || 0,
        wt: parseFloat(formData.wt) || 0,
        rate: parseFloat(formData.rate) || 0,
        labour_rate: formData.labour_rate !== undefined && formData.labour_rate !== null ? parseFloat(formData.labour_rate) : 20,
        pvt_marks: formData.pvt_marks?.toString().trim() || null,
        freight_amount: parseFloat(formData.freight_amount) || 0,
        labour_charge: parseFloat(formData.labour_charge) || 0,
        bill_charge: parseFloat(formData.bill_charge) || 0,
        toll_charge: parseFloat(formData.toll_charge) >= 0 ? parseFloat(formData.toll_charge) : 0,
        dd_charge: parseFloat(formData.dd_charge) || 0,
        other_charge: parseFloat(formData.other_charge) || 0,
        pf_charge: parseFloat(formData.pf_charge) || 0,
        total: parseFloat(formData.total) || 0,
        remark: formData.remark?.toString().trim() || null,
        short_packages_count: parseInt(formData.short_packages_count) || 0,
        is_advance_bilty: !!formData.is_advance_bilty,
        saving_option: isDraft ? 'DRAFT' : 'SAVE',
        // Bill book — backend auto-advances current_number safely.
        // Use the book the GR belongs to, not just the one selected in the dropdown: editing a B bilty
        // while series A is selected used to move it to A (wrong company + print template).
        bill_book_id: saveBook?.id || null,
        // Multi-company letterhead — send explicitly rather than relying on backend derivation from bill_book_id
        company_id: saveBook?.company_id || null,
        // Edit mode
        ...(isEditMode && currentBiltyId ? { bilty_id: currentBiltyId } : {})
      };

      console.log('📤 Sending save request to backend:', savePayload.gr_no);

      // ⭐ Save with retry — auto-retries on "resource temporarily unavailable" / 502/503/504
      const MAX_SAVE_RETRIES = 3;
      const SAVE_RETRY_DELAYS = [1500, 3000, 5000]; // 1.5s, 3s, 5s
      let res;
      let lastSaveErr = null;

      for (let attempt = 0; attempt <= MAX_SAVE_RETRIES; attempt++) {
        const saveController = new AbortController();
        const saveTimeout = setTimeout(() => saveController.abort(), 20000);
        try {
          res = await fetch(`${BILTY_API_URL}/api/bilty/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(savePayload),
            signal: saveController.signal
          });
          clearTimeout(saveTimeout);
          // Retry on server errors (502/503/504)
          if ([502, 503, 504].includes(res.status) && attempt < MAX_SAVE_RETRIES) {
            console.warn(`⚠️ Save retry ${attempt + 1}/${MAX_SAVE_RETRIES} (HTTP ${res.status})`);
            await new Promise(r => setTimeout(r, SAVE_RETRY_DELAYS[attempt] || 5000));
            continue;
          }
          break; // Success or non-retryable error
        } catch (fetchErr) {
          clearTimeout(saveTimeout);
          lastSaveErr = fetchErr;
          if (attempt < MAX_SAVE_RETRIES) {
            console.warn(`⚠️ Save retry ${attempt + 1}/${MAX_SAVE_RETRIES} (${fetchErr.name || 'network error'})`);
            await new Promise(r => setTimeout(r, SAVE_RETRY_DELAYS[attempt] || 5000));
            continue;
          }
          // All retries exhausted
          if (fetchErr.name === 'AbortError') {
            alert('❌ Save timed out after multiple attempts. Please check your internet connection and try again.');
          } else {
            alert('❌ Network error after multiple attempts. Please check your connection and try again.');
          }
          return;
        }
      }

      const resStatus = res.status; // Capture before .json() consumes response
      const result = await res.json();

      if (result.status !== 'success') {
        console.error('❌ Backend save error:', result.message);
        // ⭐ Handle 409 duplicate — same consignor + invoice already exists on another GR
        if (resStatus === 409) {
          alert(`⚠️ DUPLICATE DETECTED!\n\n${result.message}\n\nSame consignor + invoice number is already saved on another bilty.\nPlease check the details and try again.`);
        } else {
          alert(`❌ Save failed: ${result.message}`);
        }
        return;
      }

      console.log('✅ Backend save successful:', result.data?.bilty?.id);

      // ✅ USE SERVER RESPONSE — guaranteed correct data from DB
      const savedData = result.data.bilty;
      const fromCityData = result.data.from_city;
      const toCityData = result.data.to_city;

      // Update city names from backend response
      if (fromCityData?.city_name) setFromCityName(fromCityData.city_name);
      if (toCityData?.city_name) setToCityName(toCityData.city_name);

      // ⭐ Sync local bill book state from server response (NEVER calculate locally)
      const serverCurrentNumber = result.data.new_current_number;
      if (serverCurrentNumber != null && selectedBillBook) {
        setSelectedBillBook(prev => ({ ...prev, current_number: serverCurrentNumber }));
        console.log('📘 Bill book current_number synced from server:', serverCurrentNumber);
      }

      // ⭐ Store server-provided next GR for instant use in resetForm (fast bilty creation)
      const nextGrNo = result.data.next_gr_no;
      if (nextGrNo && !isEditMode) {
        serverNextGrNoRef.current = nextGrNo;
        console.log('📋 Next GR from server save response:', nextGrNo);
      }

      // ⭐ GR reservation completion + auto-advance to next GR (for new bilties only)
      if (!isEditMode && savedData?.id) {
        let nextReservedGR = null;

        if (grReservation.hasReservation) {
          console.log('🎫 Completing GR reservation:', grReservation.reservedGRNo);
          const nextRes = await grReservation.completeAndReserveNext();
          if (nextRes?.gr_no) {
            nextReservedGR = nextRes.gr_no;
          }
        }

        // If no next GR from server save response OR pending reservation, auto-reserve next
        if (!serverNextGrNoRef.current && !nextReservedGR) {
          console.log('🔄 No next GR available, auto-reserving next...');
          const newRes = await grReservation.reserveNext();
          if (newRes?.gr_no) {
            nextReservedGR = newRes.gr_no;
          }
        }

        // Store auto-reserved GR in ref for instant use in resetForm
        if (nextReservedGR && !serverNextGrNoRef.current) {
          serverNextGrNoRef.current = nextReservedGR;
          console.log('📋 Next GR from auto-reserve:', nextReservedGR);
        }

        // Refresh next-available list (awaited so data is fresh for resetForm)
        await grReservation.refreshNextAvailable();
      }

      // Refresh existing bilties list
      const { data: updatedBilties } = await supabase
        .from('bilty')
        .select('id, gr_no, consignor_name, consignee_name, bilty_date, total, saving_option')
        .eq('branch_id', user.branch_id)
        .eq('is_active', true)
        .order('created_at', { ascending: false });
      setExistingBilties(updatedBilties || []);

      // ⭐ BACKGROUND PDF UPLOAD — lazy-load jsPDF only when needed
      if (savedData && savedData.id) {
        import('../../utils/biltyPdfUpload').then(({ uploadBiltyPdf }) => {
          uploadBiltyPdf(savedData, null, savedData.bill_book_id || selectedBillBook?.id || null)
            .then((url) => {
              if (url) console.log('📄 [Background] PDF uploaded:', url);
            })
            .catch((err) => console.error('📄 [Background] PDF upload error:', err));
        });
      }
      
      // Show print modal if not draft — use backend data for correct city names
      if (!isDraft) {
        setSavedBiltyData(savedData);
        // Set city names from backend response for print
        if (toCityData?.city_name) setToCityName(toCityData.city_name);
        if (fromCityData?.city_name) setFromCityName(fromCityData.city_name);
        setShowPrintModal(true);
      } else {
        resetForm();
      }
      
      console.log('Save process completed successfully via backend');

    } catch (error) {
      console.error('Error saving bilty:', error);
      alert('❌ Save failed: ' + (error?.message || 'Network error. Please try again.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const resetForm = async () => {
    // Priority: server save response > reservation > next-available list > local generation
    const serverNextGr = serverNextGrNoRef.current;
    const currentReservedGR = grReservation.reservedGRNo;
    const nextFromBackend = grReservation.nextAvailable?.[0]?.gr_no;
    const newGrNo = serverNextGr || currentReservedGR || nextFromBackend || (selectedBillBook ? generateGRNumber(selectedBillBook) : '');
    
    // Clear the server next GR after using it (one-time use)
    serverNextGrNoRef.current = null;
    
    setFormData({
      gr_no: newGrNo,
      branch_id: user.branch_id,
      staff_id: user.id,
      from_city_id: formData.from_city_id,
      to_city_id: '',
      bilty_date: format(new Date(), 'yyyy-MM-dd'),
      delivery_type: 'godown-delivery',
      consignor_name: '',
      consignor_gst: '',
      consignor_number: '',
      consignee_name: '',
      consignee_gst: '',
      consignee_number: '',
      transport_name: '',
      transport_gst: '',
      transport_number: '',
      transport_id: null,
      payment_mode: 'to-pay',
      contain: '',
      invoice_no: '',
      invoice_value: 0,
      invoice_date: format(new Date(), 'yyyy-MM-dd'),
      e_way_bill: '',
      document_number: '',
      no_of_pkg: 0,
      wt: 0,
      rate: 0,
      labour_rate: 20,
      pvt_marks: '',
      freight_amount: 0,
      labour_charge: 0,
      bill_charge: 50,
      toll_charge: 20,
      dd_charge: 0,
      other_charge: 0,
      pf_charge: 0,
      total: 70,
      remark: '',
      short_packages_count: 0,
      is_advance_bilty: false,
      saving_option: 'SAVE',
      // Reset internal state flags
      _rate_unit: 'PER_KG',
      _rate_unit_override: false,
      _labour_unit: 'PER_NAG',
      _minimum_freight: 0,
      _is_minimum_applied: false,
      _dd_charge_applied: 0,
      _rs_charge_applied: 0,
      _local_charge_applied: 0,
      _payment_mode_manual: false,
      _payment_mode_from_profile: false,
      _delivery_type_manual: false
    });
    
    // Clear cached consignor/consignee rate profiles — otherwise a stale profile from the
    // PREVIOUS bilty (keyed by destination city) can silently reapply on the next bilty if it
    // happens to go to the same city, overriding the correct new consignor/consignee's rate.
    setConsignorRatesByCity({});
    setConsigneeRatesByCity({});

    // Always set to new mode after reset
    setIsEditMode(false);
    setCurrentBiltyId(null);
    setToCityName('');
    setSavedBiltyData(null); // Clear saved bilty data
    
    // Increment reset key to force component re-renders and clear local states
    setResetKey(prev => prev + 1);
    
    // Clear any remaining localStorage data
    localStorage.removeItem('editBiltyData');
    
    console.log('Form reset to new mode, keeping reserved GR:', currentReservedGR || 'none');
  };
  const toggleEditMode = () => {
    if (!isEditMode) {
      // Switching to edit mode - clear form and enable edit
      setIsEditMode(true);
      setCurrentBiltyId(null);
      
      // Trigger focus on GR search input via a custom event
      // This will be picked up by the GRNumberSection component
      setTimeout(() => {
        const event = new CustomEvent('focusGRSearch');
        window.dispatchEvent(event);
        console.log('🎯 Edit mode activated - Focus event dispatched');
      }, 100);
    } else {
      // Switching to new mode - reset form
      resetForm();
    }
  };

  const handleBillBookSelect = (book) => {
    setSelectedBillBook(book);
    // The hook will auto-fetch next-available for the new bill book via useEffect
    // For immediate display, use local generation as fallback
    if (!isEditMode) {
      const grNo = generateGRNumber(book);
      setFormData(prev => ({ ...prev, gr_no: grNo }));
    }
    setShowBillBookDropdown(false);
  };
  const handlePrint = () => {
    setShowPrintModal(false);
    setShowPrintBilty(true);
  };

  const handleSaveOnly = () => {
    setShowPrintModal(false);
    resetForm();  };

  const handlePrintClose = () => {
    setShowPrintBilty(false);
  // Always reset to new bilty after print, regardless of edit mode
    resetForm();
  };

  const refreshConsignorConsigneeData = async () => {
    try {
      const [consignorsRes, consigneesRes] = await Promise.all([
        supabase.from('consignors').select('*').order('company_name'),
        supabase.from('consignees').select('*').order('company_name')
      ]);
      
      setConsignors(consignorsRes.data || []);
      setConsignees(consigneesRes.data || []);
    } catch (error) {
      console.error('Error refreshing consignor/consignee data:', error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-gray-50 to-slate-100">
        <Navbar />
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-16 h-16 bg-gradient-to-r from-slate-700 to-slate-500 rounded-full flex items-center justify-center mx-auto mb-6 animate-pulse">
              <FileText className="w-8 h-8 text-black" />
            </div>
            <div className="text-2xl font-bold text-black mb-2">movesure.io</div>
            <div className="w-20 h-1 bg-gradient-to-r from-slate-700 to-slate-500 mx-auto rounded-full mb-4"></div>
            <div className="text-lg font-semibold text-black">Loading Bilty Form...</div>
            <div className="text-sm text-gray-600 mt-2">Preparing your workspace...</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-gray-50 to-slate-100">
      <Navbar />
      <div className="w-full px-4 py-3">
        {/* Bill Book / Company Selector — re-enabled so a branch with multiple
            companies (e.g. SS TRANSPORT CORPORATION vs SS MOVESECURE LOGISTICS
            PVT LTD) can pick which one this bilty prints/numbers under. */}
        {billBooks.length > 1 && (
          <div className="flex justify-between items-center mb-3">
            {/* Bill Book Selector — compact pill, default book pre-selected on load */}
            <div className="relative">
              <button
                onClick={() => setShowBillBookDropdown(!showBillBookDropdown)}
                className="bg-slate-700 text-white pl-2.5 pr-2 py-1 rounded-md font-medium hover:bg-slate-600 transition-colors flex items-center gap-1.5 shadow-sm text-xs"
                title="Bill Book"
              >
                <Settings className="w-3 h-3 opacity-70" />
                <span>
                  {selectedBillBook
                    ? `${selectedBillBook.prefix || ''}...${selectedBillBook.postfix || ''} — ${companies.find(c => c.id === selectedBillBook.company_id)?.company_name || 'No company'}`
                    : 'Select Bill Book'}
                </span>
                {selectedBillBook && selectedBillBook.id === branchData?.default_bill_book_id && (
                  <span className="px-1 rounded bg-emerald-500 text-white text-[9px] font-bold uppercase">Default</span>
                )}
                <ChevronDown className="w-3 h-3" />
              </button>

              {showBillBookDropdown && (
                <div className="absolute z-30 left-0 mt-1 w-72 bg-white border border-slate-200 rounded-lg shadow-xl max-h-64 overflow-y-auto">
                  {billBooks.map((book) => {
                    const isBranchDefault = book.id === branchData?.default_bill_book_id;
                    const isSelected = book.id === selectedBillBook?.id;
                    return (
                    <button
                      key={book.id}
                      onClick={() => handleBillBookSelect(book)}
                      className={`w-full px-3 py-2 text-left hover:bg-slate-50 border-b border-slate-100 transition-colors first:rounded-t-lg last:rounded-b-lg last:border-b-0 ${
                        isSelected ? 'bg-slate-100' : ''
                      }`}
                    >
                      <div className="text-xs font-bold text-black flex items-center gap-1.5">
                        <span>
                          {book.prefix || ''}{String(book.from_number).padStart(book.digits, '0')} -
                          {book.prefix || ''}{String(book.to_number).padStart(book.digits, '0')}{book.postfix || ''}
                        </span>
                        {isBranchDefault && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold uppercase tracking-wide">
                            Default
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-indigo-600 font-medium">
                        {companies.find(c => c.id === book.company_id)?.company_name || 'No company assigned'}
                      </div>
                      <div className="text-[11px] text-gray-600">
                        Next: {generateGRNumber(book)}
                      </div>
                    </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Edit Mode Indicator */}
            {isEditMode && currentBiltyId && (
              <div className="bg-gradient-to-r from-amber-400 to-orange-500 text-black px-3 py-1 rounded-md font-bold text-xs border border-amber-300 shadow-sm">
                EDITING: {formData.gr_no}
              </div>
            )}
          </div>
        )}

        {/* Keyboard Shortcuts */}
        {showShortcuts && (
          <div className="mb-6 rounded-xl border border-slate-200 bg-white/70 p-4 shadow-sm">
            <div className="text-sm text-slate-600 text-center font-medium">
              <span className="font-semibold">Keyboard Shortcuts:</span> Ctrl+S (Save) | Ctrl+D (Draft) | Ctrl+N (New) | Ctrl+E (Edit) | Alt+N (New Bill) | Alt+C (Challan) | Enter (Next Field)
            </div>
          </div>
        )}

        {/* Form Sections - Compact Layout */}
  <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-4 space-y-4">
          {/* Row 1: GR Number Management */}
          <GRNumberSection 
            formData={formData}
            setFormData={setFormData}
            billBooks={billBooks}
            selectedBillBook={selectedBillBook}
            setSelectedBillBook={setSelectedBillBook}
            onLoadExistingBilty={loadExistingBilty}
            isEditMode={isEditMode}
            setIsEditMode={setIsEditMode}
            toggleEditMode={toggleEditMode}
            resetForm={resetForm}
            existingBilties={bookBilties}
            showShortcuts={showShortcuts}
            cities={cities}
            grSequenceError={grSequenceError}
            onFixGRSequence={fixGRSequence}
            grReservation={grReservation}
            nextAvailable={grReservation.nextAvailable}
            billBookValidation={grReservation.billBookValidation}
          />

          {/* ⭐ Live GR Reservation Status - Multi-user */}
          <GRLiveStatus
            branchReservations={grReservation.branchReservations}
            recentBilties={grReservation.recentBilties}
            currentUserId={user?.id}
            currentReservation={grReservation.reservation}
            reserving={grReservation.reserving}
            onRefresh={grReservation.refreshStatus}
            onReleaseById={grReservation.releaseById}
            onSwitchToReservation={grReservation.switchToReservation}
            myPendingReservations={grReservation.myPendingReservations}
            nextAvailable={grReservation.nextAvailable}
            grReservation={grReservation}
            enabled={!isEditMode}
          />

          {/* Row 2: City & Transport */}
          <CityTransportSection
            key={`city-transport-${resetKey}`}
            formData={formData}
            setFormData={setFormData}
            cities={cities}
            transports={transports}
            transportByCityId={transportByCityId}
            consignorRatesByCity={consignorRatesByCity}
            consigneeRatesByCity={consigneeRatesByCity}
            defaultRateByCityId={defaultRateByCityId}
            rates={rates}
            fromCityName={fromCityName}
            resetKey={resetKey}
          />

          {/* Row 3: Consignor & Consignee */}
          <ConsignorConsigneeSection
            key={`consignor-consignee-${resetKey}`}
            formData={formData}
            setFormData={setFormData}
            consignors={consignors}
            consignees={consignees}
            onDataUpdate={refreshConsignorConsigneeData}
          />

          {/* Row 4: Invoice Details */}
          <InvoiceDetailsSection
            key={`invoice-${resetKey}`}
            formData={formData}
            setFormData={setFormData}
            isEditMode={isEditMode}
          />          {/* Row 5: Package & Charges */}
          <PackageChargesSection
            key={`charges-${resetKey}`}
            formData={formData}
            setFormData={setFormData}
            rates={rates}
            cities={cities}
            consignorRatesByCity={consignorRatesByCity}
            consigneeRatesByCity={consigneeRatesByCity}
            defaultRateByCityId={defaultRateByCityId}
            onSave={handleSave}
            onSaveDraft={() => handleSave(true)}
            onReset={resetForm}
            saving={saving}
            isEditMode={isEditMode}
            showShortcuts={showShortcuts}
          />
        </div>
      </div>

      {/* Print Modal */}
      <PrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        onPrint={handlePrint}
        onSaveOnly={handleSaveOnly}
        biltyData={savedBiltyData}
        branchData={branchData}
        cities={cities}
        fromCityName={fromCityName}
        toCityName={toCityName}
        showShortcuts={showShortcuts}
        onNewBilty={resetForm}
        showPaymentForm={showPaymentForm}
        setShowPaymentForm={setShowPaymentForm}
        paymentStatus={paymentStatus}
        setPaymentStatus={setPaymentStatus}
        billBookId={savedBiltyData?.bill_book_id || selectedBillBook?.id || null}
      />      {/* Print Component */}
      {showPrintBilty && savedBiltyData && (
        <PrintBilty
          biltyData={savedBiltyData}
          branchData={branchData}
                  fromCityName={fromCityName}
          toCityName={toCityName}
          onClose={handlePrintClose}        />      )}
    </div>
  );
}