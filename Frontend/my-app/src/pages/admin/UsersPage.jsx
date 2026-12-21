import { useEffect, useState } from "react";
import api from "../../api/axios.js";
import { Search, Mail, Calendar } from "lucide-react";
import Pagination from "../../components/Pagination.jsx";

const UsersPage = () => {
  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const { data } = await api.get("/admin/users", {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        });
        setUsers(data.users || []);
      } catch (err) {
        console.error("Users fetch error:", err);
      }
    };

    fetchUsers();
  }, []);


  const filteredUsers = users.filter((user) => {
    const matchesSearch =
      user.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Active" && user.isVerified) ||
      (statusFilter === "Inactive" && !user.isVerified);

    return matchesSearch && matchesStatus;
  });

  const activeUsers = users.filter((u) => u.isVerified).length;
  const inactiveUsers = users.length - activeUsers;
  const paginatedUsers = filteredUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="admin-page users-page">
      <div className="max-w-7xl mx-auto">
        <div className="mb-12">
          <h1 className="text-5xl font-serif mb-3 text-[#111111] text1">Customer Directory</h1>
          <p className="text-[#6B7280] text">
            View and manage all registered users
          </p>
        </div>

        <div className="admin-metrics grid grid-cols-1 text md:grid-cols-3 gap-6 mb-12">
          <div className="border rounded p-6">
            <p className="text-[10px] font-bold text1  uppercase tracking-[0.2em] text-[#6B7280] mb-3">
              Total Users
            </p>
            <p className="text-4xl text1 font-serif text-[#111111]">{users.length}</p>
          </div>

          <div className="border rounded p-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B7280] mb-3">
              Active Users
            </p>
            <p className="text-4xl text1 font-serif text-green-600">
              {activeUsers}
            </p>
          </div>

          <div className="border rounded p-6">
            <p className="text-[10px] font-bold  uppercase tracking-[0.2em] text-[#6B7280] mb-3">
              Inactive Users
            </p>
            <p className="text-4xl font-serif text1 text-[#A8C7F0]">
              {inactiveUsers}
            </p>
          </div>
        </div>

        <div className="admin-filters border rounded p-6 mb-8 space-y-4">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-3 w-5 h-5 text-[#382A3A]/40" />
              <input aria-label="Search users"
                type="text"
                placeholder="Search by name or email..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                className="w-full pl-12 pr-4 text-[#111111] text py-3 border rounded focus:outline-none focus:ring-1 focus:ring-[#E35336]"
              />
            </div>

            <div className="flex gap-2">
              {["All", "Active", "Inactive"].map((status) => (
                <button
                  key={status}
                  aria-pressed={statusFilter === status}
                  onClick={() => { setStatusFilter(status); setCurrentPage(1); }}
                  className={`px-6 text py-3 text-[10px] font-bold uppercase tracking-[0.1em] ${
                    statusFilter === status
                      ? "bg-[#111111] text-[#FFFFFF]"
                      : "border hover:bg-[#EAEAEA]/20 text-[#111111]"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border rounded admin-list overflow-hidden">
          <div className="overflow-x-auto">
            <table className="admin-records w-full">
              <thead className="border-b bg-[#D8C9FF]/20">
                <tr>
                  <th className="px-6 py-4 text1 text-[#111111] text-left text-[10px] font-bold uppercase tracking-[0.2em]">
                    Name
                  </th>
                  <th className="px-6 py-4 text-left text1 text-[#111111] text-[10px] font-bold uppercase tracking-[0.2em]">
                    Email
                  </th>
                  <th className="px-6 py-4 text-left text-[10px] font-bold text1 text-[#111111] uppercase tracking-[0.2em]">
                    Registered
                  </th>
                  <th className="px-6 py-4 text-left text-[10px] font-bold text1 text-[#111111] uppercase tracking-[0.2em]">
                    Orders
                  </th>
                  <th className="px-6 py-4 text-left text-[10px] font-bold text1 text-[#111111] uppercase tracking-[0.2em]">
                    Status
                  </th>

                </tr>
              </thead>

              <tbody>
                {paginatedUsers.map((user) => (
                  <tr
                    key={user._id}
                    className="border-b hover:bg-[#FFFAF3]"
                  >
                    <td data-label="Name" className="px-6 text text-[#111111] py-4 font-medium">
                      {user.name || "No Name"}
                    </td>

                    <td data-label="Email" className="px-6 py-4 text-sm text-[#111111]">
                      <div className="flex text items-center gap-2">
                        <Mail className="w-4 h-4" />
                        {user.email}
                      </div>
                    </td>

                    <td data-label="Registered" className="px-6 py-4 text-sm text-[#111111]">
                      <div className="flex text items-center gap-2">
                        <Calendar className="w-4 h-4" />
                        {new Date(user.createdAt).toLocaleDateString()}
                      </div>
                    </td>

                    <td data-label="Orders" className="px-6 py-4 ext text-[#111111] font-medium">
                      {user.totalOrders || 0}
                    </td>

                    <td data-label="Status" className="px-6 py-4">
                      <span
                        className={`text-[10px] font-bold text uppercase px-3 py-1 rounded ${
                          user.isVerified
                            ? "bg-green-100 text-green-600"
                            : "bg-gray-200 text-[#111111]"
                        }`}
                      >
                        {user.isVerified ? "Active" : "Inactive"}
                      </span>
                    </td>


                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredUsers.length === 0 && (
            <div className="px-6 py-12 text-center text-[#6B7280]">
              No users found.
            </div>
          )}
        </div>

        <Pagination page={currentPage} pageSize={pageSize} total={filteredUsers.length} onPageChange={setCurrentPage} label="users" />


      </div>
    </div>
  );
};

export default UsersPage;
