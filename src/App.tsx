import { lazy, Suspense } from "react"
import { BrowserRouter, Routes, Route } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AuthProvider } from "./contexts/AuthContext"
import Navbar from "./components/Navbar"
import AuthModal from "./components/AuthModal"
import CommandPalette from "./components/CommandPalette"

const Alerts = lazy(() => import("./pages/Alerts"))
const CompareProducts = lazy(() => import("./pages/CompareProducts"))
const Home = lazy(() => import("./pages/Home"))
const ProductDetails = lazy(() => import("./pages/ProductDetails"))
const SearchResults = lazy(() => import("./pages/SearchResults"))
const Dashboard = lazy(() => import("./pages/Dashboard"))
const Wishlist = lazy(() => import("./pages/Wishlist"))
const PriceDrops = lazy(() => import("./pages/PriceDrops"))
const Categories = lazy(() => import("./pages/Categories"))
const FoodCompare = lazy(() => import("./pages/FoodCompare"))
const ExtensionGuide = lazy(() => import("./pages/ExtensionGuide"))
const Login = lazy(() => import("./pages/Login"))

const queryClient = new QueryClient()

function PageLoading() {
  return <div role="status" className="py-12 text-center text-sm text-slate-500">Loading…</div>
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <CommandPalette />
          <Suspense fallback={<PageLoading />}>
            <Routes>
              {/* Full-screen standalone route — no Navbar / padding */}
              <Route path="/login" element={<Login />} />

              {/* All other routes share the app shell */}
              <Route
                path="/*"
                element={
                  <div className="min-h-screen bg-background flex flex-col font-sans text-text-primary">
                    <Navbar />
                    <AuthModal />
                    <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
                      <Suspense fallback={<PageLoading />}>
                        <Routes>
                          <Route path="/" element={<Home />} />
                          <Route path="/categories" element={<Categories />} />
                          <Route path="/food" element={<FoodCompare />} />
                          <Route path="/extension" element={<ExtensionGuide />} />
                          <Route path="/search" element={<SearchResults />} />
                          <Route path="/compare" element={<CompareProducts />} />
                          <Route path="/product/:id" element={<ProductDetails />} />
                          <Route path="/alerts" element={<Alerts />} />
                          <Route path="/dashboard" element={<Dashboard />} />
                          <Route path="/wishlist" element={<Wishlist />} />
                          <Route path="/drops" element={<PriceDrops />} />
                        </Routes>
                      </Suspense>
                    </main>
                  </div>
                }
              />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
