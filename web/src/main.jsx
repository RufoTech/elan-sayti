import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App.jsx';
import Home from './pages/Home.jsx';
import ListingDetail from './pages/ListingDetail.jsx';
import Auth from './pages/Auth.jsx';
import CreateListing from './pages/CreateListing.jsx';
import MyListings from './pages/MyListings.jsx';
import Favorites from './pages/Favorites.jsx';
import { SaleHubLink, SaleHubModeration } from './pages/SaleHub.jsx';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route element={<App />}>
        <Route path="/" element={<Home />} />
        <Route path="/elan/:id" element={<ListingDetail />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/yeni" element={<CreateListing />} />
        <Route path="/elanlarim" element={<MyListings />} />
        <Route path="/sevimliler" element={<Favorites />} />
        <Route path="/salehub/bagla" element={<SaleHubLink />} />
        <Route path="/salehub/moderasiya" element={<SaleHubModeration />} />
      </Route>
    </Routes>
  </BrowserRouter>,
);
