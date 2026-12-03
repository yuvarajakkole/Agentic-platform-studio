import { useState } from 'react';
import { TrendingUp, Users, ThumbsUp, MessageSquare } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AppLayout from '@/components/AppLayout';
import StatCard from '@/components/StatCard';

const barData = [
  { name: 'Oct', questions: 2100 },
  { name: 'Nov', questions: 1950 },
  { name: 'Dec', questions: 2200 },
  { name: 'Jan', questions: 2050 },
  { name: 'Feb', questions: 2400 },
];

const pieData = [
  { name: 'Positive', value: 96.6, color: 'hsl(142, 71%, 45%)' },
  { name: 'Negative', value: 3.4, color: 'hsl(0, 84%, 60%)' },
];

const Analytics = () => {
  const [period, setPeriod] = useState('monthly');

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="page-header">Enhanced Analytics</h1>
            <p className="page-subtitle">Comprehensive insights into agent performance and user interactions</p>
          </div>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-40 bg-card border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="weekly">Weekly</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <StatCard
            title="Total Questions"
            value="12,450"
            change="+15.2% from last period"
            changeType="positive"
            icon={<MessageSquare className="w-6 h-6" />}
          />
          <StatCard
            title="Unique Users"
            value="2,340"
            change="+8.7% from last period"
            changeType="positive"
            icon={<Users className="w-6 h-6" />}
          />
          <StatCard
            title="Positive Feedback"
            value="96.6%"
            change="+2.1% from last period"
            changeType="positive"
            icon={<ThumbsUp className="w-6 h-6" />}
          />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bar Chart */}
          <div className="bg-card rounded-xl border border-border/50 p-5">
            <div className="flex items-center gap-2 mb-5">
              <TrendingUp className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">Questions Asked by Time Period</h2>
            </div>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" />
                  <YAxis stroke="hsl(var(--muted-foreground))" />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'hsl(var(--card))', 
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px'
                    }} 
                  />
                  <Bar dataKey="questions" fill="hsl(180, 49%, 48%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Pie Chart */}
          <div className="bg-card rounded-xl border border-border/50 p-5">
            <div className="flex items-center gap-2 mb-5">
              <ThumbsUp className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">Feedback Breakdown</h2>
            </div>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={80}
                    outerRadius={120}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Legend 
                    verticalAlign="bottom" 
                    formatter={(value, entry: any) => (
                      <span style={{ color: 'hsl(var(--foreground))' }}>
                        {value}: {entry.payload?.value}%
                      </span>
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default Analytics;
